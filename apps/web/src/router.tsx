import { createBrowserRouter, Navigate } from 'react-router';
import {
  FullPageSpinner,
  RequireActiveAffiliate,
  RequireActiveShop,
  RequireAuth,
  RequireCustomer,
  RequirePermission,
} from '@/components/guards';
import { AffiliateLayout } from '@/components/layout/affiliate-layout';
import { AccountLayout } from '@/components/layout/account-layout';
import { AdminLayout } from '@/components/layout/admin-layout';
import { SellerLayout } from '@/components/layout/seller-layout';
import { ShopLayout } from '@/components/layout/shop-layout';
import { ErrorPage } from '@/pages/error';
import { HomePage } from '@/pages/home';
import { NotFoundPage } from '@/pages/not-found';

/**
 * Bảng đường dẫn của web (React Router). Đường dẫn tiếng Việt không dấu.
 * - Khu mua hàng: /, /dang-nhap, /tai-khoan/...
 * - Kênh người bán: /kenh-nguoi-ban/... (shop đang hoạt động)
 * - Cộng tác viên: /cong-tac-vien/... (CTV đã được duyệt, P7); đăng ký ở /cong-tac-vien/dang-ky
 * - Quản trị: /quan-tri/... (có bộ quyền admin)
 * Trang chủ tải ngay; các trang khác tải khi mở lần đầu (`lazy`) để lần vào web đầu tiên nhẹ hơn.
 */
export const router = createBrowserRouter([
  {
    element: <ShopLayout />,
    // Mở thẳng một trang tải riêng (ví dụ /dang-nhap): hiện vòng xoay trong lúc tải
    HydrateFallback: FullPageSpinner,
    errorElement: <ErrorPage />,
    children: [
      { index: true, element: <HomePage /> },
      {
        path: 'trang/:slug',
        lazy: () => import('@/pages/content-page').then((m) => ({ Component: m.ContentPage })),
      },
      {
        path: 'dang-nhap',
        lazy: () => import('@/pages/auth/login').then((m) => ({ Component: m.LoginPage })),
      },
      {
        path: 'dang-ky',
        lazy: () => import('@/pages/auth/register').then((m) => ({ Component: m.RegisterPage })),
      },
      {
        path: 'xac-minh-email',
        lazy: () =>
          import('@/pages/auth/verify-email').then((m) => ({ Component: m.VerifyEmailPage })),
      },
      {
        path: 'quen-mat-khau',
        lazy: () =>
          import('@/pages/auth/forgot-password').then((m) => ({ Component: m.ForgotPasswordPage })),
      },
      {
        path: 'danh-muc/:slug',
        lazy: () => import('@/pages/catalog/category').then((m) => ({ Component: m.CategoryPage })),
      },
      {
        path: 'tim-kiem',
        lazy: () => import('@/pages/catalog/search').then((m) => ({ Component: m.SearchPage })),
      },
      {
        path: 'san-pham/:productId',
        lazy: () => import('@/pages/catalog/product').then((m) => ({ Component: m.ProductPage })),
      },
      {
        path: 'shop/:shopId',
        lazy: () => import('@/pages/catalog/shop').then((m) => ({ Component: m.ShopPage })),
      },
      {
        // Tất cả gian hàng (SHP-06)
        path: 'gian-hang',
        lazy: () =>
          import('@/pages/catalog/shops').then((m) => ({ Component: m.ShopsDirectoryPage })),
      },
      {
        // Cổng thanh toán MÔ PHỎNG (khi chưa có khóa VNPay): không cần đăng nhập, giống trang của cổng thật
        path: 'thanh-toan/mo-phong',
        lazy: () =>
          import('@/pages/checkout/mock-gateway').then((m) => ({ Component: m.MockGatewayPage })),
      },
      {
        element: <RequireAuth />,
        children: [
          {
            // Tài khoản quản trị không mua, không chat, không làm CTV (tài liệu 28)
            element: <RequireCustomer />,
            children: [
              {
                // P7: đăng ký cộng tác viên (trong khu mua hàng)
                path: 'cong-tac-vien/dang-ky',
                lazy: () =>
                  import('@/pages/affiliate/apply').then((m) => ({
                    Component: m.AffiliateApplyPage,
                  })),
              },
              {
                path: 'gio-hang',
                lazy: () => import('@/pages/cart/cart').then((m) => ({ Component: m.CartPage })),
              },
              {
                path: 'dat-hang',
                lazy: () =>
                  import('@/pages/checkout/checkout').then((m) => ({ Component: m.CheckoutPage })),
              },
              {
                path: 'thanh-toan/ket-qua',
                lazy: () =>
                  import('@/pages/checkout/payment-result').then((m) => ({
                    Component: m.PaymentResultPage,
                  })),
              },
              {
                path: 'tin-nhan',
                lazy: () =>
                  import('@/pages/chat/buyer-chat').then((m) => ({ Component: m.BuyerChatPage })),
              },
              {
                path: 'tin-nhan/:conversationId',
                lazy: () =>
                  import('@/pages/chat/buyer-chat').then((m) => ({ Component: m.BuyerChatPage })),
              },
            ],
          },
          {
            path: 'tai-khoan',
            element: <AccountLayout />,
            children: [
              { index: true, element: <Navigate to="ho-so" replace /> },
              {
                path: 'ho-so',
                lazy: () =>
                  import('@/pages/account/profile').then((m) => ({ Component: m.ProfilePage })),
              },
              {
                path: 'mat-khau',
                lazy: () =>
                  import('@/pages/account/password').then((m) => ({ Component: m.PasswordPage })),
              },
              {
                path: 'dia-chi',
                lazy: () =>
                  import('@/pages/account/addresses').then((m) => ({ Component: m.AddressesPage })),
              },
              {
                path: 'kho-voucher',
                lazy: () =>
                  import('@/pages/account/vouchers').then((m) => ({ Component: m.VouchersPage })),
              },
              {
                path: 'don-mua',
                lazy: () =>
                  import('@/pages/account/orders').then((m) => ({ Component: m.OrdersPage })),
              },
              {
                path: 'don-mua/:orderId',
                lazy: () =>
                  import('@/pages/account/order-detail').then((m) => ({
                    Component: m.OrderDetailPage,
                  })),
              },
              {
                path: 'don-mua/:orderId/tra-hang/:shopOrderId',
                lazy: () =>
                  import('@/pages/account/return-request').then((m) => ({
                    Component: m.ReturnRequestPage,
                  })),
              },
              {
                path: 'tra-hang',
                lazy: () =>
                  import('@/pages/account/returns').then((m) => ({ Component: m.ReturnsPage })),
              },
              {
                path: 'tra-hang/:returnId',
                lazy: () =>
                  import('@/pages/account/return-detail').then((m) => ({
                    Component: m.ReturnDetailPage,
                  })),
              },
              {
                path: 'danh-gia',
                lazy: () =>
                  import('@/pages/account/reviews').then((m) => ({ Component: m.MyReviewsPage })),
              },
              {
                path: 'yeu-thich',
                lazy: () =>
                  import('@/pages/account/liked-products').then((m) => ({
                    Component: m.LikedProductsPage,
                  })),
              },
              {
                path: 'shop-theo-doi',
                lazy: () =>
                  import('@/pages/account/followed-shops').then((m) => ({
                    Component: m.FollowedShopsPage,
                  })),
              },
              {
                path: 'thong-bao',
                lazy: () =>
                  import('@/pages/account/notifications').then((m) => ({
                    Component: m.NotificationsPage,
                  })),
              },
              {
                path: 'shop',
                lazy: () =>
                  import('@/pages/account/my-shop').then((m) => ({ Component: m.MyShopPage })),
              },
              {
                path: 'bao-cao-vi-pham',
                lazy: () =>
                  import('@/pages/account/violation-reports').then((m) => ({
                    Component: m.MyViolationReportsPage,
                  })),
              },
              {
                path: 'shop/dang-ky',
                lazy: () =>
                  import('@/pages/account/shop-apply').then((m) => ({
                    Component: m.ShopApplyPage,
                  })),
              },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    element: <RequireAuth />,
    HydrateFallback: FullPageSpinner,
    errorElement: <ErrorPage />,
    children: [
      {
        path: 'kenh-nguoi-ban',
        element: <RequireActiveShop />,
        children: [
          {
            element: <SellerLayout />,
            children: [
              {
                path: 'thong-bao',
                lazy: () =>
                  import('@/pages/account/notifications').then((m) => ({
                    Component: m.SellerNotificationsPage,
                  })),
              },
              {
                index: true,
                lazy: () =>
                  import('@/pages/seller/overview').then((m) => ({
                    Component: m.SellerOverviewPage,
                  })),
              },
              {
                path: 'san-pham',
                lazy: () =>
                  import('@/pages/seller/products').then((m) => ({ Component: m.ProductsPage })),
              },
              {
                path: 'san-pham/moi',
                lazy: () =>
                  import('@/pages/seller/product-form').then((m) => ({
                    Component: m.ProductFormPage,
                  })),
              },
              {
                path: 'san-pham/:productId',
                lazy: () =>
                  import('@/pages/seller/product-form').then((m) => ({
                    Component: m.ProductFormPage,
                  })),
              },
              {
                path: 'tiep-thi-lien-ket',
                lazy: () =>
                  import('@/pages/seller/affiliate').then((m) => ({
                    Component: m.SellerAffiliatePage,
                  })),
              },
              {
                path: 'voucher',
                lazy: () =>
                  import('@/pages/seller/vouchers').then((m) => ({
                    Component: m.SellerVouchersPage,
                  })),
              },
              {
                // Flash Sale (FLS-01)
                path: 'flash-sale',
                lazy: () =>
                  import('@/pages/seller/flash-sales').then((m) => ({
                    Component: m.SellerFlashSalesPage,
                  })),
              },
              {
                path: 'don-hang',
                lazy: () =>
                  import('@/pages/seller/orders').then((m) => ({
                    Component: m.SellerOrdersPage,
                  })),
              },
              {
                path: 'don-hang/:shopOrderId',
                lazy: () =>
                  import('@/pages/seller/order-detail').then((m) => ({
                    Component: m.SellerOrderDetailPage,
                  })),
              },
              {
                path: 'tra-hang',
                lazy: () =>
                  import('@/pages/seller/returns').then((m) => ({
                    Component: m.SellerReturnsPage,
                  })),
              },
              {
                path: 'tra-hang/:returnId',
                lazy: () =>
                  import('@/pages/seller/return-detail').then((m) => ({
                    Component: m.SellerReturnDetailPage,
                  })),
              },
              {
                path: 'danh-gia',
                lazy: () =>
                  import('@/pages/seller/reviews').then((m) => ({
                    Component: m.SellerReviewsPage,
                  })),
              },
              {
                path: 'tin-nhan',
                lazy: () =>
                  import('@/pages/seller/chat').then((m) => ({ Component: m.SellerChatPage })),
              },
              {
                path: 'tin-nhan/:conversationId',
                lazy: () =>
                  import('@/pages/seller/chat').then((m) => ({ Component: m.SellerChatPage })),
              },
              {
                path: 'trang-shop',
                lazy: () =>
                  import('@/pages/seller/shop-page').then((m) => ({
                    Component: m.ShopPageBuilder,
                  })),
              },
              {
                path: 'cai-dat-ban-hang',
                lazy: () =>
                  import('@/pages/seller/sales-settings').then((m) => ({
                    Component: m.SalesSettingsPage,
                  })),
              },
              {
                path: 'ho-so-shop',
                lazy: () =>
                  import('@/pages/seller/shop-profile').then((m) => ({
                    Component: m.ShopProfilePage,
                  })),
              },
              {
                path: 'tai-chinh',
                lazy: () =>
                  import('@/pages/seller/finance').then((m) => ({
                    Component: m.SellerFinancePage,
                  })),
              },
              {
                path: 'bao-cao',
                lazy: () =>
                  import('@/pages/seller/reports').then((m) => ({
                    Component: m.SellerReportsPage,
                  })),
              },
            ],
          },
        ],
      },
      {
        // P7: khu Cộng tác viên
        path: 'cong-tac-vien',
        element: <RequireActiveAffiliate />,
        children: [
          {
            element: <AffiliateLayout />,
            children: [
              {
                path: 'thong-bao',
                lazy: () =>
                  import('@/pages/account/notifications').then((m) => ({
                    Component: m.AffiliateNotificationsPage,
                  })),
              },
              {
                index: true,
                lazy: () =>
                  import('@/pages/affiliate/overview').then((m) => ({
                    Component: m.AffiliateOverviewPage,
                  })),
              },
              {
                path: 'san-pham',
                lazy: () =>
                  import('@/pages/affiliate/products').then((m) => ({
                    Component: m.AffiliateProductsPage,
                  })),
              },
              {
                path: 'don-hang',
                lazy: () =>
                  import('@/pages/affiliate/orders').then((m) => ({
                    Component: m.AffiliateOrdersPage,
                  })),
              },
              {
                path: 'vi',
                lazy: () =>
                  import('@/pages/affiliate/wallet').then((m) => ({
                    Component: m.AffiliateWalletPage,
                  })),
              },
              {
                path: 'ho-so',
                lazy: () =>
                  import('@/pages/affiliate/profile').then((m) => ({
                    Component: m.AffiliateProfilePage,
                  })),
              },
            ],
          },
        ],
      },
      {
        path: 'quan-tri',
        element: <RequirePermission />,
        children: [
          {
            element: <AdminLayout />,
            children: [
              {
                index: true,
                lazy: () =>
                  import('@/pages/admin/overview').then((m) => ({
                    Component: m.AdminOverviewPage,
                  })),
              },
              {
                element: <RequirePermission any={['SYSTEM', 'MODERATION']} />,
                children: [
                  {
                    path: 'flash-sale',
                    lazy: () =>
                      import('@/pages/admin/flash-sales').then((m) => ({
                        Component: m.AdminFlashSalesPage,
                      })),
                  },
                  {
                    path: 'flash-sale/theo-doi',
                    lazy: () =>
                      import('@/pages/admin/flash-monitor').then((m) => ({
                        Component: m.FlashMonitorPage,
                      })),
                  },
                ],
              },
              {
                element: <RequirePermission any={['SYSTEM']} />,
                children: [
                  {
                    path: 'ly-do',
                    lazy: () =>
                      import('@/pages/admin/reasons').then((m) => ({
                        Component: m.AdminReasonsPage,
                      })),
                  },
                  {
                    path: 'thong-bao',
                    lazy: () =>
                      import('@/pages/admin/announcements').then((m) => ({
                        Component: m.AnnouncementsPage,
                      })),
                  },
                ],
              },
              {
                element: <RequirePermission any={['MODERATION']} />,
                children: [
                  {
                    path: 'duyet-shop',
                    lazy: () =>
                      import('@/pages/admin/shop-approvals').then((m) => ({
                        Component: m.ShopApprovalsPage,
                      })),
                  },
                  {
                    path: 'duyet-shop/:approvalId',
                    lazy: () =>
                      import('@/pages/admin/shop-approval-detail').then((m) => ({
                        Component: m.ShopApprovalDetailPage,
                      })),
                  },
                  {
                    path: 'duyet-ctv',
                    lazy: () =>
                      import('@/pages/admin/affiliates').then((m) => ({
                        Component: m.AffiliateApprovalsPage,
                      })),
                  },
                  {
                    path: 'duyet-ctv/:approvalId',
                    lazy: () =>
                      import('@/pages/admin/affiliates').then((m) => ({
                        Component: m.AffiliateApprovalDetailPage,
                      })),
                  },
                  {
                    path: 'cong-tac-vien',
                    lazy: () =>
                      import('@/pages/admin/affiliates').then((m) => ({
                        Component: m.AdminAffiliatesPage,
                      })),
                  },
                  {
                    path: 'danh-muc',
                    lazy: () =>
                      import('@/pages/admin/categories').then((m) => ({
                        Component: m.CategoriesPage,
                      })),
                  },
                  {
                    path: 'thuong-hieu',
                    lazy: () =>
                      import('@/pages/admin/brands').then((m) => ({ Component: m.BrandsPage })),
                  },
                  {
                    path: 'shop',
                    lazy: () =>
                      import('@/pages/admin/shops').then((m) => ({ Component: m.ShopsPage })),
                  },
                  {
                    path: 'shop/:shopId',
                    lazy: () =>
                      import('@/pages/admin/shop-detail').then((m) => ({
                        Component: m.ShopDetailPage,
                      })),
                  },
                  {
                    path: 'bao-cao-vi-pham',
                    lazy: () =>
                      import('@/pages/admin/violation-reports').then((m) => ({
                        Component: m.ViolationReportsPage,
                      })),
                  },
                  {
                    path: 'san-pham',
                    lazy: () =>
                      import('@/pages/admin/products').then((m) => ({
                        Component: m.AdminProductsPage,
                      })),
                  },
                  {
                    path: 'danh-gia',
                    lazy: () =>
                      import('@/pages/admin/reviews').then((m) => ({
                        Component: m.AdminReviewsPage,
                      })),
                  },
                  {
                    path: 'bao-cao-vi-pham/:reportId',
                    lazy: () =>
                      import('@/pages/admin/violation-reports').then((m) => ({
                        Component: m.ViolationReportDetailPage,
                      })),
                  },
                ],
              },
              {
                element: <RequirePermission any={['FINANCE']} />,
                children: [
                  {
                    path: 'voucher',
                    lazy: () =>
                      import('@/pages/admin/vouchers').then((m) => ({
                        Component: m.AdminVouchersPage,
                      })),
                  },
                  {
                    path: 'duyet-don',
                    lazy: () =>
                      import('@/pages/admin/order-checks').then((m) => ({
                        Component: m.OrderChecksPage,
                      })),
                  },
                  {
                    path: 'duyet-don/:checkId',
                    lazy: () =>
                      import('@/pages/admin/order-checks').then((m) => ({
                        Component: m.OrderCheckDetailPage,
                      })),
                  },
                  {
                    path: 'hoan-tien',
                    lazy: () =>
                      import('@/pages/admin/refunds').then((m) => ({ Component: m.RefundsPage })),
                  },
                  {
                    path: 'doi-soat-cod',
                    lazy: () =>
                      import('@/pages/admin/cod-reconciliation').then((m) => ({
                        Component: m.CodReconciliationsPage,
                      })),
                  },
                  {
                    path: 'doi-soat-cod/:id',
                    lazy: () =>
                      import('@/pages/admin/cod-reconciliation').then((m) => ({
                        Component: m.CodReconciliationDetailPage,
                      })),
                  },
                  {
                    path: 'doi-soat-vnpay',
                    lazy: () =>
                      import('@/pages/admin/vnpay-reconciliation').then((m) => ({
                        Component: m.VnpayReconciliationPage,
                      })),
                  },
                  {
                    path: 'rut-tien',
                    lazy: () =>
                      import('@/pages/admin/withdrawals').then((m) => ({
                        Component: m.WithdrawalsPage,
                      })),
                  },
                  {
                    path: 'dieu-chinh-vi',
                    lazy: () =>
                      import('@/pages/admin/adjustments').then((m) => ({
                        Component: m.AdjustmentsPage,
                      })),
                  },
                ],
              },
              {
                element: <RequirePermission any={['SYSTEM', 'FINANCE']} />,
                children: [
                  {
                    path: 'bao-cao',
                    lazy: () =>
                      import('@/pages/admin/reports').then((m) => ({
                        Component: m.AdminReportsPage,
                      })),
                  },
                ],
              },
              {
                element: <RequirePermission any={['SUPPORT']} />,
                children: [
                  {
                    path: 'don-hang',
                    lazy: () =>
                      import('@/pages/admin/orders').then((m) => ({
                        Component: m.AdminOrdersPage,
                      })),
                  },
                  {
                    path: 'don-hang/:orderId',
                    lazy: () =>
                      import('@/pages/admin/orders').then((m) => ({
                        Component: m.AdminOrderDetailPage,
                      })),
                  },
                  {
                    path: 'tra-hang',
                    lazy: () =>
                      import('@/pages/admin/returns').then((m) => ({
                        Component: m.AdminReturnsPage,
                      })),
                  },
                  {
                    path: 'tra-hang/:returnId',
                    lazy: () =>
                      import('@/pages/admin/returns').then((m) => ({
                        Component: m.AdminReturnDetailPage,
                      })),
                  },
                  {
                    path: 'tranh-chap',
                    lazy: () =>
                      import('@/pages/admin/disputes').then((m) => ({
                        Component: m.DisputesPage,
                      })),
                  },
                  {
                    path: 'thu-ghn',
                    lazy: () =>
                      import('@/pages/admin/carrier-test').then((m) => ({
                        Component: m.CarrierTestPage,
                      })),
                  },
                  {
                    path: 'tranh-chap/:disputeId',
                    lazy: () =>
                      import('@/pages/admin/disputes').then((m) => ({
                        Component: m.DisputeDetailPage,
                      })),
                  },
                ],
              },
              {
                element: <RequirePermission any={['SYSTEM', 'FINANCE']} />,
                children: [
                  {
                    path: 'cau-hinh',
                    lazy: () =>
                      import('@/pages/admin/settings').then((m) => ({ Component: m.SettingsPage })),
                  },
                ],
              },
              {
                element: <RequirePermission any={['SYSTEM']} />,
                children: [
                  {
                    path: 'trang-chu',
                    lazy: () =>
                      import('@/pages/admin/home-builder').then((m) => ({
                        Component: m.HomeBuilderPage,
                      })),
                  },
                  {
                    path: 'trang-noi-dung',
                    lazy: () =>
                      import('@/pages/admin/content-pages').then((m) => ({
                        Component: m.ContentPagesPage,
                      })),
                  },
                  {
                    path: 'thong-tin-san',
                    lazy: () =>
                      import('@/pages/admin/site-info').then((m) => ({
                        Component: m.SiteInfoPage,
                      })),
                  },
                  {
                    path: 'banner',
                    lazy: () =>
                      import('@/pages/admin/banners').then((m) => ({ Component: m.BannersPage })),
                  },
                  {
                    path: 'nguoi-dung',
                    lazy: () =>
                      import('@/pages/admin/users').then((m) => ({ Component: m.UsersPage })),
                  },
                  {
                    path: 'nhat-ky',
                    lazy: () =>
                      import('@/pages/admin/audit-logs').then((m) => ({
                        Component: m.AuditLogsPage,
                      })),
                  },
                  {
                    path: 'suc-khoe-he-thong',
                    lazy: () =>
                      import('@/pages/admin/system-health').then((m) => ({
                        Component: m.SystemHealthPage,
                      })),
                  },
                  {
                    path: 'tro-ly-ai',
                    lazy: () =>
                      import('@/pages/admin/assistant').then((m) => ({
                        Component: m.AssistantStatsPage,
                      })),
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    path: 'quan-tri/dang-nhap',
    HydrateFallback: FullPageSpinner,
    errorElement: <ErrorPage />,
    lazy: () =>
      import('@/pages/admin/admin-login').then((m) => ({ Component: m.AdminLoginRedirect })),
  },
  {
    path: 'quan-tri/quen-mat-khau',
    HydrateFallback: FullPageSpinner,
    errorElement: <ErrorPage />,
    lazy: () =>
      import('@/pages/admin/admin-login').then((m) => ({ Component: m.AdminForgotPasswordPage })),
  },
  { path: 'admin', element: <Navigate to="/quan-tri" replace /> },
]);
