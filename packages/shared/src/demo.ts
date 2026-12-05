/**
 * Dữ liệu DEMO (lệnh `pnpm seed:demo`): 14 seller có shop đã duyệt, 1 buyer, 1 admin và 20 người mua đã
 * đánh giá (DEMO_REVIEWERS), mật khẩu chung. Mỗi service tự nạp phần của mình vào database của mình, dùng
 * chung các mã cố định dưới đây. Chỉ để chạy thử và trình diễn, không dùng cho môi trường thật.
 */
/** Mật khẩu demo khi chạy trên máy dev; bản đưa lên Internet phải đặt biến DEMO_PASSWORD riêng */
export const DEMO_PASSWORD = 'demo12345';

export const DEMO_USERS = {
  sellerA: {
    id: '00000000-0000-4000-8000-0000000000a1',
    email: 'taoxanh@example.com',
    fullName: 'Trần Minh Khoa',
    phone: '0901000001',
  },
  sellerB: {
    id: '00000000-0000-4000-8000-0000000000b1',
    email: 'galaxyhub@example.com',
    fullName: 'Lê Thu Hà',
    phone: '0901000002',
  },
  buyer: {
    id: '00000000-0000-4000-8000-0000000000c1',
    email: 'buyer@example.com',
    fullName: 'Nguyễn Văn An',
    phone: '0901000003',
  },
  /**
   * Khách mới chưa có lịch sử mua (tài liệu 27): đơn COD từ ngưỡng của tài khoản này bị giữ chờ admin duyệt,
   * dùng để trình diễn kiểm tra đơn theo rủi ro. buyer@example.com thì có sẵn đơn đã nhận nên tự qua.
   */
  newBuyer: {
    id: '00000000-0000-4000-8000-0000000000c2',
    email: 'khachmoi@example.com',
    fullName: 'Phạm Thu Trang',
    phone: '0901000099',
  },
  /** Admin có đủ 4 bộ quyền, để trình diễn khu quản trị */
  admin: {
    id: '00000000-0000-4000-8000-0000000000d1',
    email: 'admin@example.com',
    fullName: 'Quản trị viên Demo',
    phone: '0901000004',
  },
  sellerC: {
    id: '00000000-0000-4000-8000-0000000001c1',
    email: 'saoviet@example.com',
    fullName: 'Phạm Quốc Bảo',
    phone: '0901000005',
  },
  sellerD: {
    id: '00000000-0000-4000-8000-0000000001d1',
    email: 'phophukien@example.com',
    fullName: 'Đỗ Thị Lan',
    phone: '0901000006',
  },
  sellerE: {
    id: '00000000-0000-4000-8000-0000000001e1',
    email: 'laptopbk@example.com',
    fullName: 'Nguyễn Đức Thắng',
    phone: '0901000007',
  },
  sellerF: {
    id: '00000000-0000-4000-8000-0000000001f1',
    email: 'gearzone@example.com',
    fullName: 'Võ Minh Trí',
    phone: '0901000008',
  },
  sellerG: {
    id: '00000000-0000-4000-8000-000000000201',
    email: 'amthanhviet@example.com',
    fullName: 'Huỳnh Gia Hân',
    phone: '0901000009',
  },
  sellerH: {
    id: '00000000-0000-4000-8000-000000000211',
    email: 'maycugiatot@example.com',
    fullName: 'Bùi Văn Hùng',
    phone: '0901000010',
  },
  sellerI: {
    id: '00000000-0000-4000-8000-000000000221',
    email: 'dongho24h@example.com',
    fullName: 'Trần Thị Mỹ',
    phone: '0901000011',
  },
  sellerJ: {
    id: '00000000-0000-4000-8000-000000000231',
    email: 'didongmientrung@example.com',
    fullName: 'Lê Hoàng Nam',
    phone: '0901000012',
  },
  sellerK: {
    id: '00000000-0000-4000-8000-000000000241',
    email: 'minhphat@example.com',
    fullName: 'Đinh Minh Phát',
    phone: '0901000013',
  },
  sellerL: {
    id: '00000000-0000-4000-8000-000000000251',
    email: 'phuongnam@example.com',
    fullName: 'Châu Ngọc Yến',
    phone: '0901000014',
  },
  sellerM: {
    id: '00000000-0000-4000-8000-000000000261',
    email: 'thudo@example.com',
    fullName: 'Nguyễn Tiến Dũng',
    phone: '0901000015',
  },
  sellerN: {
    id: '00000000-0000-4000-8000-000000000271',
    email: 'nhatlong@example.com',
    fullName: 'Phan Nhật Long',
    phone: '0901000016',
  },
} as const;

/**
 * 20 người mua demo đã mua và đánh giá sản phẩm (đơn cũ đã hoàn tất, tạo bởi seed của marketplace).
 * Đăng nhập được bằng mật khẩu demo, ví dụ khach01@example.com.
 */
export const DEMO_REVIEWERS = [
  ['Nguyễn Thị Hồng', 'Hà Nội'],
  ['Trần Văn Long', 'Hồ Chí Minh'],
  ['Lê Minh Châu', 'Đà Nẵng'],
  ['Phạm Gia Huy', 'Hà Nội'],
  ['Hoàng Thu Trang', 'Hồ Chí Minh'],
  ['Vũ Đức Anh', 'Hà Nội'],
  ['Đặng Ngọc Mai', 'Hồ Chí Minh'],
  ['Bùi Quang Vinh', 'Đà Nẵng'],
  ['Đỗ Thanh Tâm', 'Hồ Chí Minh'],
  ['Ngô Bảo Ngọc', 'Hà Nội'],
  ['Dương Hải Đăng', 'Hồ Chí Minh'],
  ['Lý Phương Thảo', 'Hà Nội'],
  ['Mai Tuấn Kiệt', 'Đà Nẵng'],
  ['Trịnh Khánh Linh', 'Hồ Chí Minh'],
  ['Phan Văn Toàn', 'Hà Nội'],
  ['Hồ Thị Thanh', 'Hồ Chí Minh'],
  ['Cao Minh Nhật', 'Hà Nội'],
  ['Tạ Thùy Dương', 'Đà Nẵng'],
  ['Lâm Chí Thanh', 'Hồ Chí Minh'],
  ['Kiều Anh Thư', 'Hà Nội'],
].map(([fullName, city], i) => {
  const n = String(i + 1).padStart(2, '0');
  return {
    id: `00000000-0000-4000-8000-0000000003${n}`,
    email: `khach${n}@example.com`,
    fullName: fullName!,
    phone: `09020000${n}`,
    city: city as DemoCity,
  };
});

/** Tỉnh/thành có trong dữ liệu địa chỉ mẫu (services/marketplace-service/src/locations/sample-locations.ts) */
export type DemoCity = 'Hà Nội' | 'Hồ Chí Minh' | 'Đà Nẵng';

/** Mười bốn shop demo; tên, mô tả, logo, sản phẩm nằm trong services/marketplace-service/seed */
export const DEMO_SHOPS = {
  A: {
    id: '00000000-0000-4000-8000-0000000000a2',
    owner: DEMO_USERS.sellerA,
    name: 'Táo Xanh Mobile',
    description:
      'Chuyên iPhone, iPad, MacBook và phụ kiện chính hãng. Giao nhanh 2 giờ nội thành Hà Nội.',
    city: 'Hà Nội',
    street: '25 Kim Mã',
    bankAccount: {
      bankName: 'Vietcombank',
      accountNumber: '0011004455667',
      accountName: 'TRAN MINH KHOA',
    },
  },
  B: {
    id: '00000000-0000-4000-8000-0000000000b2',
    owner: DEMO_USERS.sellerB,
    name: 'Galaxy Hub',
    description: 'Điện thoại Android, âm thanh và đồ dùng hằng ngày. Đổi trả trong 7 ngày.',
    city: 'Hồ Chí Minh',
    street: '120 Lê Lợi',
    bankAccount: {
      bankName: 'Techcombank',
      accountNumber: '19035566778899',
      accountName: 'LE THU HA',
    },
  },
  C: {
    id: '00000000-0000-4000-8000-0000000001c2',
    owner: DEMO_USERS.sellerC,
    name: 'Sao Việt Digital',
    description:
      'Đại lý điện thoại, máy tính bảng và đồng hồ thông minh chính hãng. Giao trong ngày nội thành TP.HCM.',
    city: 'Hồ Chí Minh',
    street: '88 Nguyễn Thị Minh Khai',
    bankAccount: {
      bankName: 'ACB',
      accountNumber: '24681357900',
      accountName: 'PHAM QUOC BAO',
    },
  },
  D: {
    id: '00000000-0000-4000-8000-0000000001d2',
    owner: DEMO_USERS.sellerD,
    name: 'Phố Phụ Kiện',
    description:
      'Sạc, cáp, tai nghe, loa và phụ kiện điện thoại có tem phân phối. Lỗi do nhà sản xuất đổi mới trong 30 ngày.',
    city: 'Hà Nội',
    street: '15 Thái Hà',
    bankAccount: {
      bankName: 'MB Bank',
      accountNumber: '0350011223344',
      accountName: 'DO THI LAN',
    },
  },
  E: {
    id: '00000000-0000-4000-8000-0000000001e2',
    owner: DEMO_USERS.sellerE,
    name: 'Laptop Bách Khoa',
    description:
      'MacBook, laptop Windows, PC và màn hình cho sinh viên và dân văn phòng. Cài đặt phần mềm miễn phí trọn đời máy.',
    city: 'Hà Nội',
    street: '42 Tạ Quang Bửu',
    bankAccount: {
      bankName: 'BIDV',
      accountNumber: '12510000778899',
      accountName: 'NGUYEN DUC THANG',
    },
  },
  F: {
    id: '00000000-0000-4000-8000-0000000001f2',
    owner: DEMO_USERS.sellerF,
    name: 'Gear Zone',
    description:
      'Máy chơi game, tay cầm, màn hình tần số quét cao và chuột cho game thủ. Máy được test kỹ trước khi giao.',
    city: 'Hồ Chí Minh',
    street: '210 Cách Mạng Tháng 8',
    bankAccount: {
      bankName: 'Sacombank',
      accountNumber: '060255667788',
      accountName: 'VO MINH TRI',
    },
  },
  G: {
    id: '00000000-0000-4000-8000-000000000202',
    owner: DEMO_USERS.sellerG,
    name: 'Âm Thanh Việt',
    description:
      'Tai nghe và loa bluetooth chính hãng JBL, Samsung, Apple. Có phòng nghe thử tại cửa hàng.',
    city: 'Hồ Chí Minh',
    street: '56 Lý Tự Trọng',
    bankAccount: {
      bankName: 'VPBank',
      accountNumber: '188877766655',
      accountName: 'HUYNH GIA HAN',
    },
  },
  H: {
    id: '00000000-0000-4000-8000-000000000212',
    owner: DEMO_USERS.sellerH,
    name: 'Máy Cũ Giá Tốt',
    description:
      'iPhone, Samsung, iPad, MacBook cũ đẹp 97–99%, kiểm tra 30 bước trước khi bán, bảo hành 6 tháng tại shop.',
    city: 'Hà Nội',
    street: '120 Cầu Giấy',
    bankAccount: {
      bankName: 'Vietinbank',
      accountNumber: '108866554433',
      accountName: 'BUI VAN HUNG',
    },
  },
  I: {
    id: '00000000-0000-4000-8000-000000000222',
    owner: DEMO_USERS.sellerI,
    name: 'Đồng Hồ Thông Minh 24h',
    description:
      'Apple Watch, Galaxy Watch và tai nghe không dây. Miễn phí dán màn hình đồng hồ khi mua tại shop.',
    city: 'Đà Nẵng',
    street: '30 Bạch Đằng',
    bankAccount: {
      bankName: 'TPBank',
      accountNumber: '02233445566',
      accountName: 'TRAN THI MY',
    },
  },
  J: {
    id: '00000000-0000-4000-8000-000000000232',
    owner: DEMO_USERS.sellerJ,
    name: 'Di Động Miền Trung',
    description:
      'Điện thoại Samsung, Xiaomi, OPPO, iPhone giá tốt cho khách miền Trung. Giao nhanh Đà Nẵng, Huế, Quảng Nam.',
    city: 'Đà Nẵng',
    street: '145 Nguyễn Văn Linh',
    bankAccount: {
      bankName: 'Agribank',
      accountNumber: '2001206655443',
      accountName: 'LE HOANG NAM',
    },
  },
  K: {
    id: '00000000-0000-4000-8000-000000000242',
    owner: DEMO_USERS.sellerK,
    name: 'Minh Phát Mobile',
    description:
      'Điện thoại, máy tính bảng, laptop và phụ kiện mới 100%. Giao nhanh nội thành Hà Nội.',
    city: 'Hà Nội',
    street: '68 Xã Đàn',
    bankAccount: {
      bankName: 'Vietcombank',
      accountNumber: '0011007788990',
      accountName: 'DINH MINH PHAT',
    },
  },
  L: {
    id: '00000000-0000-4000-8000-000000000252',
    owner: DEMO_USERS.sellerL,
    name: 'Phương Nam Digital',
    description:
      'Đồ công nghệ chính hãng cho khách miền Nam. Đổi trả trong 7 ngày nếu lỗi nhà sản xuất.',
    city: 'Hồ Chí Minh',
    street: '301 Võ Văn Tần',
    bankAccount: {
      bankName: 'Techcombank',
      accountNumber: '19037788990011',
      accountName: 'CHAU NGOC YEN',
    },
  },
  M: {
    id: '00000000-0000-4000-8000-000000000262',
    owner: DEMO_USERS.sellerM,
    name: 'Công Nghệ Thủ Đô',
    description:
      'Điện thoại, iPad, MacBook và đồng hồ thông minh. Hỗ trợ cài đặt miễn phí khi nhận máy.',
    city: 'Hà Nội',
    street: '99 Trần Đại Nghĩa',
    bankAccount: {
      bankName: 'BIDV',
      accountNumber: '12510009988776',
      accountName: 'NGUYEN TIEN DUNG',
    },
  },
  N: {
    id: '00000000-0000-4000-8000-000000000272',
    owner: DEMO_USERS.sellerN,
    name: 'Nhật Long Store',
    description:
      'Điện thoại và đồ công nghệ giá tốt tại Đà Nẵng. Kiểm tra máy cùng khách trước khi giao.',
    city: 'Đà Nẵng',
    street: '212 Lê Duẩn',
    bankAccount: {
      bankName: 'MB Bank',
      accountNumber: '0350099887766',
      accountName: 'PHAN NHAT LONG',
    },
  },
} as const;
