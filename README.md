# OrderFlow Dashboard

OrderFlow is a full-stack order management dashboard built with React, TypeScript, Supabase and Stripe.

The application allows authenticated users to manage customers, products and orders, generate secure Stripe Checkout sessions and automatically update payment statuses through signed webhooks.

## Features

* User registration, login and logout
* Protected application routes
* Customer management
* Product management
* Product activation and deactivation
* Order creation and editing
* Multiple products and quantities per order
* Automatic order total calculation
* Order and payment status management
* Dynamic dashboard statistics
* Stripe Checkout integration
* Stripe webhook signature verification
* Automatic payment confirmation
* Protection against editing or deleting paid orders
* PostgreSQL Row Level Security
* Responsive dashboard interface

## Technology Stack

### Frontend

* React
* TypeScript
* Vite
* React Router
* CSS

### Backend and Database

* Supabase
* PostgreSQL
* Supabase Authentication
* Row Level Security
* PostgreSQL functions and triggers
* Supabase Edge Functions

### Payments

* Stripe Checkout
* Stripe Webhooks
* Signed webhook verification

## Application Flow

1. The user registers or logs in.
2. The user creates customers and products.
3. An order is created by selecting a customer, products and quantities.
4. PostgreSQL automatically calculates the order total.
5. The frontend calls the `create-checkout-session` Edge Function.
6. The Edge Function creates a Stripe Checkout Session.
7. The customer completes the sandbox payment.
8. Stripe sends a signed event to the `stripe-webhook` Edge Function.
9. The webhook verifies the Stripe signature, amount and currency.
10. The order payment status is automatically updated to `PAID`.

## Project Structure

```text
orderflow-dashboard/
├── public/
├── src/
│   ├── components/
│   ├── context/
│   ├── layouts/
│   ├── lib/
│   ├── pages/
│   ├── types/
│   ├── App.css
│   └── main.tsx
├── supabase/
│   ├── functions/
│   │   ├── create-checkout-session/
│   │   └── stripe-webhook/
│   ├── migrations/
│   │   ├── 20260715000000_initial_schema.sql
│   │   └── 20260715000100_harden_rpc_permissions.sql
│   └── config.toml
├── .env.example
├── package.json
└── README.md
```

## Database

The PostgreSQL schema contains the following main tables:

* `customers`
* `products`
* `orders`
* `order_items`

The database also includes:

* Row Level Security policies
* User ownership through `auth.uid()`
* Foreign key constraints
* Automatic order total recalculation
* Transactional order saving through an RPC function
* Protection against deleting paid or processed orders
* Stripe Checkout Session tracking
* Payment timestamps
* Indexes and uniqueness constraints

Database changes are versioned inside:

```text
supabase/migrations/
```

The initial migration creates the complete schema. The permissions migration removes anonymous access from the `save_order_with_items` RPC function.

## Environment Variables

Create a `.env.local` file in the project root:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
```

A safe template is available in `.env.example`.

Never commit `.env.local`, Stripe secret keys, Supabase access tokens or webhook signing secrets.

## Installation

Clone the repository:

```bash
git clone https://github.com/your-username/orderflow-dashboard.git
cd orderflow-dashboard
```

Install the dependencies:

```bash
npm install
```

Create the environment file:

```bash
cp .env.example .env.local
```

Add the Supabase project URL and publishable key to `.env.local`.

Start the development server:

```bash
npm run dev
```

The application will normally be available at:

```text
http://localhost:5173
```

## Supabase Setup

Authenticate with the Supabase CLI:

```bash
npx supabase login
```

Link a Supabase project:

```bash
npx supabase link --project-ref your-project-reference
```

Apply the database migrations:

```bash
npx supabase db push
```

Deploy the Checkout Edge Function:

```bash
npx supabase functions deploy create-checkout-session
```

Deploy the Stripe webhook:

```bash
npx supabase functions deploy stripe-webhook --no-verify-jwt
```

The Checkout function is called by authenticated application users.

The Stripe webhook is publicly reachable because Stripe cannot provide a Supabase user JWT. Every webhook request is instead authenticated through Stripe signature verification.

## Edge Function Secrets

Configure the following secrets in Supabase:

```text
STRIPE_SECRET_KEY
STRIPE_WEBHOOK_SECRET
APP_URL
```

Example development URL:

```text
APP_URL=http://localhost:5173
```

For production, replace `APP_URL` with the deployed frontend address.

## Stripe Configuration

Create a Stripe sandbox webhook destination using:

```text
https://your-project-reference.supabase.co/functions/v1/stripe-webhook
```

Subscribe it to:

```text
checkout.session.completed
checkout.session.async_payment_succeeded
checkout.session.async_payment_failed
```

Store the resulting webhook signing secret in Supabase as:

```text
STRIPE_WEBHOOK_SECRET
```

## Stripe Sandbox Testing

A successful sandbox payment can be simulated with:

```text
Card number: 4242 4242 4242 4242
Expiration date: any future date
CVC: any three digits
```

No real payment is processed in sandbox mode.

## Security

OrderFlow includes:

* Authentication-protected routes
* PostgreSQL Row Level Security
* User-owned database records
* Server-side Stripe Checkout creation
* Stripe webhook signature verification
* Payment amount and currency validation
* Secret keys stored only in Supabase
* Environment files excluded from Git
* Anonymous RPC access removed
* Paid-order modification protection
* Paid-order deletion protection

## Available Scripts

Start the development server:

```bash
npm run dev
```

Run ESLint:

```bash
npm run lint
```

Create a production build:

```bash
npm run build
```

Preview the production build:

```bash
npm run preview
```

## Project Status

OrderFlow is a completed portfolio MVP.

Authentication, database security, customer and product management, transactional order management, Stripe Checkout and webhook-based payment processing are implemented and working.

## Author

Mario Di Biase
