<div align="center">

# 🛒 Bechedaw.com — Server (API)

### Express modular backend · Better Auth JWT (JWKS) · MongoDB · Stripe · Cloudinary

Role-based APIs for buyers, verified sellers and admins: moderated listings,
orders, server-verified Stripe payments (no webhook), reviews, wishlist,
notifications and MongoDB aggregation analytics.

[![Express](https://img.shields.io/badge/Express-4-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com)
[![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com)
[![Stripe](https://img.shields.io/badge/Stripe-635BFF?style=for-the-badge&logo=stripe&logoColor=white)](https://stripe.com)
[![Cloudinary](https://img.shields.io/badge/Cloudinary-3448C5?style=for-the-badge&logo=cloudinary&logoColor=white)](https://cloudinary.com)
[![JWT](https://img.shields.io/badge/JWT-JWKS-312E81?style=for-the-badge)](https://www.better-auth.com)

**Live API:** [bechedaw-server-f8ou.onrender.com](https://bechedaw-server-f8ou.onrender.com) (`/api/health`) · **Client Repository:** [github.com/miraj-dinajpur/bechedaw_client](https://github.com/miraj-dinajpur/bechedaw_client)

<img src="https://raw.githubusercontent.com/miraj-dinajpur/bechedaw_client/main/docs/screenshots/browse.jpg" alt="Bechedaw browse listings" width="920">

</div>

---

## ✨ What it does

| Area | Highlights |
|---|---|
| **Auth** | Better Auth lives in the Next.js client; this server verifies its JWTs via remote JWKS, then loads the **fresh** DB user (role/sellerStatus/ban always current) — `verifyToken`, `verifyAdmin`, `verifySeller` (approved only), `verifyBuyer` |
| **Listings** | Public server-side search (title/description), category/condition/location/price-range filters, price/newest/popular sorting, pagination metadata. Sellers create → `pending` → admin approves. Views counted, featured flag |
| **Categories** | Admin CRUD; deletion blocked while listings reference the category |
| **Orders** | Created only through checkout (price + seller from DB). Flow: `pending → confirmed(paid) → shipped → delivered`, cancel pending-only, conditional transitions prevent double-actions |
| **Payments** | Stripe Checkout created server-side; `POST /checkout-verify` re-retrieves the session, checks owner/order/amount, flips `pending → paid` idempotently (unique session), listing → `sold`. **No webhook.** Re-sync endpoint for pending orders |
| **Reviews** | Delivered orders only, one per order (409 on duplicate), 1–5 stars |
| **Seller applications** | `sellerApplications` collection; admin approve → role `seller` + `sellerStatus: approved`; reject keeps buyer role. Pending sellers get 403 on seller APIs |
| **Analytics** | Aggregation pipelines (`$match/$group/$project/$lookup/$sort`): admin totals, monthly orders/listings/revenue trends, popular categories, seller approval trends; seller revenue + status distribution; buyer spend stats |
| **Notifications** | In-app records on payment, shipment, delivery, listing & application decisions |
| **Images** | Cloudinary upload proxy with 1200px JPEG transformation; keys never reach the browser |

**Collections:** `user`, `session`, `account`, `verification` (Better Auth) · `categories`,
`listings`, `orders`, `payments`, `reviews`, `sellerApplications`, `notifications`.

---

## 🔌 API Overview (base `/api`)

| Group | Endpoints |
|---|---|
| Public | `GET /listings` (search/filter/sort/page) · `/listings/featured` · `/listings/locations` · `/listings/:id` · `/categories` |
| User | `GET/PATCH /users/me` · `/users/me/stats` · `/users/me/seller-stats` · `/users/me/wishlist` (GET/POST toggle) · `GET /users/notifications` + `PATCH /users/notifications/read` · `GET /users/:id/public` |
| Seller | `POST /listings` · `GET /listings/seller/mine` · `PUT/DELETE /listings/seller/:id` · `GET /orders/seller/incoming` · `PATCH /orders/seller/:id/ship` |
| Buyer | `POST /payments/create-checkout` · `POST /payments/checkout-verify` · `GET /payments/order/:orderId/sync` · `GET /payments/my` · `GET /orders/my` · `GET /orders/:id` · `PATCH /orders/:id/cancel` · `PATCH /orders/:id/deliver` · `POST /reviews` · `GET /reviews/my` · `GET /reviews/seller/:sellerId` · `GET /reviews/order/:orderId` |
| Seller application | `POST /seller-applications` · `GET /seller-applications/my` |
| Uploads | `POST /upload/image` (authenticated, multipart) |
| Admin | `GET /admin/stats` · `/admin/users` (+ban, promote-seller) · `/admin/sellers` · `/admin/applications` (+review) · `/admin/listings` (+status, delete) · `/admin/orders` (+refund) · `/admin/transactions` · `/admin/reviews` (delete) · `POST/PATCH/DELETE /categories` |

Errors: `401` missing/invalid token · `403` wrong role/banned/not-owner/pending-seller · `400` validation · `404` not found · `409` duplicates. Success shape: `{ success: true, … }`.

---

## 🚀 Run Locally

```bash
git clone https://github.com/miraj-dinajpur/bechedaw_server.git && cd bechedaw_server
cp .env.example .env     # fill values below
npm install
node scripts/seed-categories.mjs   # optional: 8 starter categories
npm run dev              # http://localhost:8000
```

### 🔐 Environment Variables

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB Atlas connection string |
| `MONGODB_DB` | Database name (`bechedaw`) |
| `CLIENT_URL` | Client origin(s), comma-separated — CORS + JWKS base |
| `STRIPE_SECRET_KEY` | Stripe secret key (server only) |
| `CLOUDINARY_URL` | Cloudinary credentials (server-side only) |
| `PORT` | Server port (Render sets automatically) |

> **JWT note:** no separate JWT secret — Better Auth signs with `BETTER_AUTH_SECRET`
> (client env); this server verifies via the public JWKS at `<CLIENT_URL>/api/auth/jwks`.

## 💳 Payment Flow (no webhook)

1. `POST /api/payments/create-checkout` (buyer token): loads listing from DB, validates it is approved/available/not-yours, creates `pending` order + `pending` payment (`sessionId` saved), creates Stripe session with metadata, returns `{ url, orderId }`
2. Buyer pays on Stripe; success page calls `POST /api/payments/checkout-verify` with `{ sessionId }`
3. Server retrieves the session from Stripe and verifies: `status=complete`, `payment_status=paid`, `metadata.buyerId` = caller, `metadata.orderId` matches, `amount_total` matches DB amount → updates payment `paid` (conditional on `pending`, so repeats are safe), order `confirmed/paid`, listing `sold`, notifies buyer + seller
4. `GET /api/payments/order/:orderId/sync` re-checks a pending session on demand (retry-friendly)

Test card: `4242 4242 4242 4242`.

## 🏗️ Modular Structure (helper-doc pattern)

```
server.js                  # entry: connect DB, then listen
src/
├── app.js                 # express app: CORS, JSON, module mounts, health, 404 + error handler
├── config/db.js           # singleton MongoClient + connectDB()/getDB()
├── middleware/            # databaseMiddleware · verifyToken · verifyAdmin · verifySeller · verifyBuyer
├── utils/                 # helpers (ids, cleanUser) · notify
└── module/<name>/         # model.js (queries) · controller.js (req/res) · route.js (endpoints+guards)
    user · category · listing · order · payment · review · sellerApplication · admin · upload (route-only)
```

## 🌐 Deployment (Render)

1. Web Service from this repo — Build: `npm install`, Start: `npm start`
2. Env vars above; `CLIENT_URL` = your Vercel URL (redeploy after setting)
3. Seed categories once: `node scripts/seed-categories.mjs`
4. Admin: sign up on the site, then set `role: "admin"` on your `user` document

<div align="center">

**Bechedaw Server — verified sellers, moderated listings, honest payments. 🛒**

</div>
