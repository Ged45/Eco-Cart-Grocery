import { createBrowserRouter } from "react-router-dom";
import App from "./App";

import ProductDetail from "./pages/product-detail";

// Pages
import HomeShop from "./pages/home-shop";
import Contact from "./pages/contact";
import Checkout from "./pages/checkout";
import Account from "./pages/account";
import Cart from "./pages/cart";
import Login from "./pages/login";
import Signup from "./pages/signup";
import ForgotPassword from "./pages/forgotpassword";
import VerifyEmail from "./pages/verify-email";
import MockCheckout from "./pages/mock-checkout";
import CheckoutReturn from "./pages/checkout-return";
import NotFound from "./pages/not-found";

import Categories from "./pages/categories";
import AboutPage from "./pages/about";

import AdminPage from "./pages/admin";
import AdminReports from "./pages/admin-reports";
import AdminShell from "./components/AdminShell";
import {
  AdminCategories,
  AdminNotifications,
  AdminPayments,
  AdminProducts,
  AdminUsers,
} from "./pages/admin-panels";

const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    children: [
      { path: "checkout", element: <Checkout /> },
      { path: "contact", element: <Contact /> },
      { path: "account", element: <Account /> },
      { path: "login", element: <Login /> },
      { path: "signup", element: <Signup /> },
      { path: "forgot-password", element: <ForgotPassword /> },
      { path: "verify-email", element: <VerifyEmail /> },
      { path: "mock-checkout/:reference", element: <MockCheckout /> },
      { path: "checkout/return", element: <CheckoutReturn /> },
      { path: "payment/return", element: <CheckoutReturn /> },
      { path: "payments/return", element: <CheckoutReturn /> },
      { path: "payment/success", element: <CheckoutReturn /> },
      { path: "payments/success", element: <CheckoutReturn /> },
      { path: "chapa/return", element: <CheckoutReturn /> },
      { path: "chapa/callback", element: <CheckoutReturn /> },
      { path: "/", element: <HomeShop /> },
      { path: "product/:productId", element: <ProductDetail /> },
      { path: "categories", element: <Categories /> },
      { path: "/cart", element: <Cart /> },
      { path: "/about", element: <AboutPage /> },
      { path: "/admin", element: <AdminPage /> },
      {
        path: "/admin/reports",
        element: (
          <AdminShell title="Sales Reports">
            <AdminReports />
          </AdminShell>
        ),
      },
      { path: "/admin/products", element: <AdminProducts /> },
      { path: "/admin/categories", element: <AdminCategories /> },
      { path: "/admin/payments", element: <AdminPayments /> },
      { path: "/admin/users", element: <AdminUsers /> },
      { path: "/admin/notifications", element: <AdminNotifications /> },
      { path: "*", element: <NotFound /> },
    ],
  },
]);

export default router;
