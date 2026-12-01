# Amoura Beauty Express — Online Shop

A public online shop for Amoura Beauty Express (clothes, bedspreads and cotton
fabrics). Customers create a free account, shop like Jumia, and check out — the
shop confirms payment and delivery with them on WhatsApp. The owner posts her
own products with photos and prices.

## What it does

- **Shop (Jumia-style):** browse and search products, product details, cart,
  checkout with name, phone and delivery address, order number, and a
  "Send this order on WhatsApp" link carrying the full order.
- **Customer accounts:** free sign-up with name, email (e.g. Gmail) and a
  password. Log in to place an order. "My orders" page with a WhatsApp button
  to chat with the shop about each order. Customers never see the manage area.
- **Owner:** a discreet "Shop owner? Log in here" link at the bottom. The
  first time it opens a one-time setup where she creates her owner email and
  password. After that only that login can add/edit/delete products, change
  settings and see/update all orders. Passwords are salted and hashed, never
  stored in plain text. Sessions last 30 days.
- **Products (owner):** photo upload (resized on the device, stored in the
  database so it survives restarts), name, price, category, description,
  sizes/colours, sold-out marking. Edit and delete any time. The shop starts
  empty — she posts the first products.
- **Contact:** her WhatsApp number (+234 816 237 0372) in a "Questions? Talk
  to the shop" section with Call and WhatsApp buttons, and it powers the
  WhatsApp order buttons. Default currency NGN (Naira); changeable in settings.
- **No card payment at checkout:** she confirms each order and arranges
  payment and delivery with the customer.

## Tech

- Node.js + Express, PostgreSQL (`pg`), bcryptjs, jsonwebtoken.
- Photos are stored in the database as resized JPEG data URLs, so they survive
  restarts and Render's free tier sleep. Nothing is stored on Render's
  ephemeral disk.
- No build step. `npm install` then `node server.js`.

## Run locally

```bash
npm install
# needs PostgreSQL:
DATABASE_URL=postgres://user:pass@localhost:5432/amoura JWT_SECRET=change-me node server.js
# or, for a quick in-memory test database (same SQL):
USE_PG_MEM=1 JWT_SECRET=change-me node server.js
```

Open http://localhost:3000

## Deploy on Render (free tier)

1. Create a GitHub repo for this code (for example `AMOURA-SHOP`) and push it.
2. In Render: New + > Blueprint, pick the repo. It creates:
   - the web service `amoura-beauty-express` (free plan), and
   - the PostgreSQL database `amoura-db` (free plan).
   `DATABASE_URL` and a generated `JWT_SECRET` are wired up automatically.
3. The shop is public at `https://amoura-beauty-express.onrender.com`
   (or the URL Render shows). The free web service sleeps after inactivity
   and wakes in about a minute.

**Important — free database expiry:** Render's free PostgreSQL databases
expire after 90 days. Before then, upgrade the database to a paid plan or
export the data, or the shop's products, accounts and orders will be lost.

## Owner first steps

1. Open the shop link, scroll to the bottom and tap "Shop owner? Log in here".
2. Create the owner email and password (one-time setup). Keep the password
   safe and do not share it.
3. Tap "Manage shop" > "Add product" and post the first products: a photo,
   a name, a price, and the sizes or colours available.
