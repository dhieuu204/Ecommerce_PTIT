/**
 * Nạp tài khoản DEMO: 14 seller (chủ 14 shop demo), 1 buyer, 1 admin đủ 4 bộ quyền và 20 người mua đã đánh giá
 * sản phẩm (DEMO_REVIEWERS), đã xác minh email, mật khẩu chung `demo12345` (bản production: biến DEMO_PASSWORD). Chạy cùng các phần khác bằng `pnpm seed:demo` ở thư mục gốc.
 * Chạy lại không tạo trùng. Chỉ dùng khi chạy thử, không chạy trên môi trường thật.
 */
import '../env';
import { DEMO_REVIEWERS, DEMO_USERS } from '@san/shared';
import { hashPassword } from '../common/password';
import { PrismaService } from '../prisma.service';
import { resolveDemoPassword } from './demo-password';

async function main() {
  const password = resolveDemoPassword(process.env);
  const prisma = new PrismaService();
  try {
    const passwordHash = await hashPassword(password);
    for (const u of [...Object.values(DEMO_USERS), ...DEMO_REVIEWERS]) {
      const byEmail = await prisma.user.findUnique({ where: { email: u.email } });
      if (byEmail && byEmail.id !== u.id) {
        throw new Error(`Email ${u.email} đã thuộc tài khoản khác, không nạp được dữ liệu demo.`);
      }
      if (byEmail) {
        console.log(`Đã có ${u.email}, bỏ qua.`);
        continue;
      }
      await prisma.user.create({
        data: {
          id: u.id,
          email: u.email,
          fullName: u.fullName,
          phone: u.phone,
          passwordHash,
          status: 'ACTIVE',
          permissions:
            u.id === DEMO_USERS.admin.id ? ['MODERATION', 'SUPPORT', 'FINANCE', 'SYSTEM'] : [],
        },
      });
      console.log(`Đã tạo ${u.email}`);
    }
    // Không ghi mật khẩu riêng ra log
    console.log(
      process.env.DEMO_PASSWORD?.trim()
        ? 'Tài khoản demo mới tạo dùng mật khẩu trong biến DEMO_PASSWORD.'
        : `Tài khoản demo dùng mật khẩu: ${password}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
