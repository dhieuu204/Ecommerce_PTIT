import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { AppError, writeAudit, type AuthUser } from '@san/nest-common';
import { Prisma, type Page } from '../../generated/prisma';
import { PrismaService } from '../prisma.service';
import { DEFAULT_PAGES, REQUIRED_SLUGS } from './default-pages';
import type { CreatePageDto, UpdatePageDto } from './dto/page.dto';

export interface PageLink {
  slug: string;
  title: string;
}

export interface PageContent extends PageLink {
  content: string;
  updatedAt: Date;
}

/** Trang nội dung ở trang admin */
export interface AdminPage extends PageContent {
  id: string;
  hidden: boolean;
  /** Trang mà form đăng ký, mở shop bắt đồng ý: không xóa, ẩn, đổi đường dẫn được */
  required: boolean;
}

/** Khóa đánh dấu đã tạo các trang mặc định (bảng site_contents) */
const SEEDED_KEY = 'default_pages';

const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy trang.');
const slugTaken = () => new AppError(409, 'SLUG_TAKEN', 'Đường dẫn này đã có trang khác dùng.');
const requiredPage = () =>
  new AppError(
    409,
    'PAGE_REQUIRED',
    'Form đăng ký hoặc mở shop đang dẫn tới trang này nên không xóa, ẩn hay đổi đường dẫn được.',
  );

const isUniqueViolation = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/** Trang nội dung do admin soạn (ADM-05): giới thiệu, điều khoản, chính sách… */
@Injectable()
export class PagesService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Trang nội dung');

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    try {
      if (await this.seedDefaults()) this.logger.log('Đã tạo các trang nội dung mặc định.');
    } catch (e) {
      this.logger.error(`Chưa tạo được trang nội dung mặc định: ${(e as Error).message}`);
    }
  }

  /** Lần chạy đầu: tạo các trang mặc định để admin sửa. Chỉ một lần, trang admin đã xóa không tự về */
  async seedDefaults(): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.siteContent.createMany({
        data: [{ key: SEEDED_KEY, value: { done: true } }],
        skipDuplicates: true,
      });
      if (count === 0) return false;
      await tx.page.createMany({ data: DEFAULT_PAGES, skipDuplicates: true });
      return true;
    });
  }

  list(): Promise<PageLink[]> {
    return this.prisma.page.findMany({
      where: { hidden: false },
      orderBy: { title: 'asc' },
      select: { slug: true, title: true },
    });
  }

  async get(slug: string): Promise<PageContent> {
    const page = await this.prisma.page.findUnique({ where: { slug } });
    if (!page || page.hidden) throw notFound();
    return this.content(page);
  }

  async adminList(): Promise<AdminPage[]> {
    const rows = await this.prisma.page.findMany({ orderBy: { title: 'asc' } });
    return rows.map((p) => this.adminView(p));
  }

  async create(admin: AuthUser, dto: CreatePageDto): Promise<AdminPage> {
    try {
      const page = await this.prisma.$transaction(async (tx) => {
        const created = await tx.page.create({
          data: {
            title: dto.title,
            slug: dto.slug,
            content: dto.content,
            hidden: dto.hidden ?? false,
          },
        });
        await this.audit(tx, admin, 'CREATE_PAGE', created, undefined, this.auditFields(created));
        return created;
      });
      return this.adminView(page);
    } catch (e) {
      throw isUniqueViolation(e) ? slugTaken() : e;
    }
  }

  async update(admin: AuthUser, id: string, dto: UpdatePageDto): Promise<AdminPage> {
    try {
      const page = await this.prisma.$transaction(async (tx) => {
        const before = await tx.page.findUnique({ where: { id } });
        if (!before) throw notFound();
        const data = {
          title: dto.title ?? before.title,
          slug: dto.slug ?? before.slug,
          content: dto.content ?? before.content,
          hidden: dto.hidden ?? before.hidden,
        };
        if (REQUIRED_SLUGS.includes(before.slug) && (data.hidden || data.slug !== before.slug)) {
          throw requiredPage();
        }
        const changed = (Object.keys(data) as Array<keyof typeof data>).filter(
          (k) => data[k] !== before[k],
        );
        if (changed.length === 0) return before;
        const after = await tx.page.update({ where: { id }, data });
        const pick = (p: Page) => Object.fromEntries(changed.map((k) => [k, p[k]]));
        await this.audit(
          tx,
          admin,
          'UPDATE_PAGE',
          after,
          { title: before.title, ...pick(before) },
          { title: after.title, ...pick(after) },
        );
        return after;
      });
      return this.adminView(page);
    } catch (e) {
      throw isUniqueViolation(e) ? slugTaken() : e;
    }
  }

  async remove(admin: AuthUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const page = await tx.page.findUnique({ where: { id } });
      if (!page) throw notFound();
      if (REQUIRED_SLUGS.includes(page.slug)) throw requiredPage();
      await tx.page.delete({ where: { id } });
      await this.audit(tx, admin, 'DELETE_PAGE', page, this.auditFields(page), undefined);
    });
  }

  private audit(
    tx: Prisma.TransactionClient,
    admin: AuthUser,
    action: string,
    page: Page,
    before: object | undefined,
    after: object | undefined,
  ): Promise<void> {
    return writeAudit(tx, {
      actor: admin,
      action,
      targetType: 'PAGE',
      targetId: page.id,
      before,
      after,
    });
  }

  private auditFields(p: Page) {
    return { title: p.title, slug: p.slug, content: p.content, hidden: p.hidden };
  }

  private content(p: Page): PageContent {
    return { slug: p.slug, title: p.title, content: p.content, updatedAt: p.updatedAt };
  }

  private adminView(p: Page): AdminPage {
    return {
      ...this.content(p),
      id: p.id,
      hidden: p.hidden,
      required: REQUIRED_SLUGS.includes(p.slug),
    };
  }
}
