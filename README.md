# Delivery Management Console

Admin and rider console for the BeRAM full-stack assignment.

## Local development

Use Node.js 22 or newer. Install dependencies with `npm ci`.
Set up the demo database and secret below, then run `npm run server` and
`npm run dev` in separate terminals.
Open the URL printed by Vite. The API health check is at `http://localhost:3000/api/health`.

## Demo database

Create a PostgreSQL database named `delivery_console`, copy `.env.example` to
`.env`, and set `DATABASE_URL` for your database. Run `npm run seed` to
create the tables and load 5 Nagpur stores, 10 riders and 200 orders.
Generate a secret with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`
and assign it to `JWT_SECRET` in `.env` before starting the API.
Re-running the seed leaves the existing demo data intact.

| **Role** | **Email** | **Demo password** |
|---|---|---|
| Admin | admin@delivery.test | DeliveryDemo2026! |
| Rider 1 | rider1@delivery.test | DeliveryDemo2026! |
| Rider 2 | rider2@delivery.test | DeliveryDemo2026! |

Sign in through the deployed frontend with any demo account. The admin can create and accept orders, while riders can mark assigned orders as picked up and delivered. The admin dashboard includes a live rider map.

The session is held in page memory, so refreshing the page signs you out.


## Demo Video

[Watch the DispatchIQ demo](https://drive.google.com/file/d/11sZdlyNvyMm3yb3ogF7lMxKYlsfHjgwb/view?usp=sharing)
