/**
 * Tài khoản người mua cho bài thử tải Flash Sale (tài liệu 20): loadtest001…loadtestNNN@example.com, đã xác minh
 * email, mật khẩu như tài khoản demo (DEMO_PASSWORD; máy dev là demo12345), mỗi tài khoản một địa chỉ mặc định
 * chép từ địa chỉ của buyer@example.com. Chạy lại không tạo trùng. Số tài khoản: biến LOADTEST_USERS (mặc định 200).
 */
import '../env';
import { DEMO_USERS } from '@san/shared';
import { hashPassword } from '../common/password';
import { PrismaService } from '../prisma.service';
import { resolveDemoPassword } from './demo-password';

export const loadtestEmail = (i: number) => `loadtest${String(i).padStart(3, '0')}@example.com`;

async function main() {
  const count = Math.min(1000, Math.max(1, Number(process.env.LOADTEST_USERS) || 200));
  const prisma = new PrismaService();
  try {
    const source = await prisma.address.findFirst({
      where: { userId: DEMO_USERS.buyer.id },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
    if (!source) {
      throw new Error('buyer@example.com chưa có địa chỉ: chạy seed:demo trước.');
    }
    const passwordHash = await hashPassword(resolveDemoPassword(process.env));
    let created = 0;
    for (let i = 1; i <= count; i++) {
      const email = loadtestEmail(i);
      if (await prisma.user.findUnique({ where: { email } })) continue;
      await prisma.user.create({
        data: {
          email,
          fullName: `Khách thử tải ${String(i).padStart(3, '0')}`,
          passwordHash,
          status: 'ACTIVE',
          permissions: [],
          addresses: {
            create: {
              receiverName: `Khách thử tải ${String(i).padStart(3, '0')}`,
              phone: source.phone,
              provinceId: source.provinceId,
              districtId: source.districtId,
              wardCode: source.wardCode,
              provinceName: source.provinceName,
              districtName: source.districtName,
              wardName: source.wardName,
              street: source.street,
              isDefault: true,
            },
          },
        },
      });
      created++;
    }
    console.log(`Tài khoản thử tải: tạo mới ${created}, tổng ${count} (loadtest001…).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
