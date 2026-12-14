# Jashore auto parts platform: full plan

13 December 2026

This file brings together the business analysis, the Phase 1 product plan, and the engineering and design build plan for the shop app and the vendor marketplace. Where the parts differ, the later part wins; two notes mark those places.

Diagrams are written in Mermaid. GitHub, GitLab, Obsidian, Notion and VS Code (with a Mermaid extension) draw them as pictures; other viewers show the diagram code.

## Contents

- [Part 1: Business analysis](#part-1-business-analysis)
  - [Verdict](#verdict)
  - [How the model works](#how-the-model-works)
  - [The Jashore market](#the-jashore-market)
  - [Who pays and why](#who-pays-and-why)
  - [Weak links and how to fix them](#weak-links-and-how-to-fix-them)
  - [Revenue model and unit economics](#revenue-model-and-unit-economics)
  - [Product: what to build first](#product-what-to-build-first)
  - [Vendor marketplace: keeping everyone on the platform](#vendor-marketplace-keeping-everyone-on-the-platform)
  - [Competition and lessons](#competition-and-lessons)
  - [Go-to-market in Jashore](#go-to-market-in-jashore)
  - [Legal and trust basics](#legal-and-trust-basics)
  - [90-day plan](#90-day-plan)
  - [Validation questions and metrics](#validation-questions-and-metrics)
- [Part 2: Phase 1 product plan](#part-2-phase-1-product-plan)
  - [What Phase 1 must achieve](#what-phase-1-must-achieve)
  - [Product principles](#product-principles)
  - [Who uses it](#who-uses-it)
  - [Key flows and speed targets](#key-flows-and-speed-targets)
  - [Sales and billing](#sales-and-billing)
  - [Parties, dues and payments](#parties-dues-and-payments)
  - [Stock and purchases](#stock-and-purchases)
  - [Catalog](#catalog)
  - [Business network: invoice links and linked ledgers](#business-network-invoice-links-and-linked-ledgers)
  - [Owner control and reports](#owner-control-and-reports)
  - [Printing, sharing and devices](#printing-sharing-and-devices)
  - [Why shops never leave](#why-shops-never-leave)
  - [Setup, onboarding and support](#setup-onboarding-and-support)
  - [Pricing in Phase 1](#pricing-in-phase-1)
  - [Technical architecture](#technical-architecture)
  - [Data model](#data-model)
  - [Offline sync](#offline-sync)
  - [Search and Bangla](#search-and-bangla)
  - [Built for extensions](#built-for-extensions)
  - [Security, privacy and data trust](#security-privacy-and-data-trust)
  - [Quality, performance and reliability](#quality-performance-and-reliability)
  - [Build roadmap and team](#build-roadmap-and-team)
  - [Open questions to settle with shops](#open-questions-to-settle-with-shops)
- [Part 3: Engineering and design build plan](#part-3-engineering-and-design-build-plan)
  - [Phases at a glance](#phases-at-a-glance)
  - [Phase 1 sprint plan](#phase-1-sprint-plan)
  - [Phase 2 plan: vendor marketplace](#phase-2-plan-vendor-marketplace)
  - [Phase 3 plan: credit, insights and new segments](#phase-3-plan-credit-insights-and-new-segments)
  - [Tech stack](#tech-stack)
  - [Code layout](#code-layout)
  - [System design](#system-design)
  - [Database schema](#database-schema)
  - [API and sync protocol](#api-and-sync-protocol)
  - [Search design](#search-design)
  - [Rendering and speed](#rendering-and-speed)
  - [Printing, PDFs and Bangla text](#printing-pdfs-and-bangla-text)
  - [Design rules for Bangladeshi shopkeepers](#design-rules-for-bangladeshi-shopkeepers)
  - [Words, numbers and dates](#words-numbers-and-dates)
  - [Visual design system](#visual-design-system)
  - [Screens, navigation and input](#screens-navigation-and-input)
  - [The memo](#the-memo)
  - [Messages and local customs](#messages-and-local-customs)
  - [Technical spikes and risks](#technical-spikes-and-risks)
  - [Environments, delivery and scaling](#environments-delivery-and-scaling)

---

## Part 1: Business analysis

### Verdict

The idea is worth testing, but in a different shape. Free software to gather inventory data, then sell that data to suppliers, breaks in three places. The version most likely to work makes the free billing app the way in, then becomes the shops' **ordering channel**: shops reorder through you, you send each order to the supplier with the best price, and you take 2–5% of every delivered order.

The data alone is not what makes money. Big brands already know roughly what each shop buys, because their sales reps visit every week. What they lack is a cheaper way to reach hundreds of small shops, collect payment and fill gaps between rep visits. Sell them that, with the data as proof.

This is bigger than a local play. Most Jashore parts shops are main suppliers to shops across Bangladesh, so winning them puts you between Jashore's suppliers and a national network of buyers.

What must be true for this to work:

1. Shops bill **most** of their daily sales through your app. Without that, the stock data is wrong and reorder suggestions are useless.
2. You build a clean parts catalog: one name per part, with the bikes or vehicles it fits. This is the hardest and most valuable thing you will build.
3. Suppliers can't simply go around you once they meet a shop. You prevent that by owning the reorder button and, later, delivery and credit.
4. You start with one segment, most likely **motorcycle parts**, and win 30–50 shops in one area before adding another segment or city.

All market figures in this part are estimates from general knowledge, not lookups (web search wasn't available). Check them on the ground in Jashore before you commit money.

### How the model works

*Shops bill for free; you earn 2–5% on every order you route*

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 440}}}%%
flowchart TD
    shops["Parts shops in Jashore<br/>Bill sales and collect dues for free<br/>Reorder from one list when stock runs low"]
    platform["Your platform<br/>Parts catalog matched to vehicle models<br/>Routes each order to the best supplier"]
    suppliers["Suppliers<br/>Dhaka wholesalers, Benapole importers,<br/>second-tier brands"]
    shops -->|"sales and stock data,<br/>orders and payment"| platform
    platform -->|"reorder list,<br/>best supplier price"| shops
    platform -->|"grouped orders,<br/>payment minus 2–5%"| suppliers
    suppliers -->|"price quotes,<br/>stock confirmations"| platform
    suppliers -.->|"parts delivered to the shop"| shops
    classDef key fill:#e6f0fb,stroke:#2f6fd0,stroke-width:2px,color:#111
    class platform key
```

Shops send sales, stock and payment through your platform. You send grouped orders to suppliers and pass on payment minus your commission. Suppliers deliver straight to the shop.

### The Jashore market

Jashore is a national wholesale hub for parts. Most of its parts shops are main suppliers to shops across Bangladesh, importing from India through Benapole, the country's busiest land port with India, which sits in Jashore district. The shops you sign up in Jashore are therefore the vendors much of the country buys from, not only local buyers. The city also sits on the Dhaka–Khulna–Benapole route, with heavy truck and bus traffic and many motorcycles, easybikes, CNG autos and farm machines.

The market splits into segments that behave very differently:

| Segment | Typical shop | Catalog difficulty | Fit as first segment |
| --- | --- | --- | --- |
| Motorcycle parts (Bajaj, Hero, TVS, Honda, Yamaha, Suzuki, Runner) | Most numerous; small counter shops, often beside a mechanic | Medium: models are standard, parts are well known | **Best.** Many shops, fast-moving parts, clear models each part fits |
| Easybike and battery-rickshaw parts | Battery, motor, controller and tyre sellers | Low to medium: many unbranded Chinese parts | Good second segment: volume is high, but prices are cutthroat |
| Truck and bus parts (Tata, Ashok Leyland, Eicher, Hino) | Fewer shops with higher order values, often near highways and terminals | High: thousands of part numbers | Later: high value per order, but needs a deep catalog |
| Tractor, power tiller and irrigation pump engines | Rural upazila shops; seasonal demand | Medium | Later: seasonal and spread across upazilas |
| Car and microbus parts | Few shops | High | Low priority |
| Lubricants, tyres, batteries | Sold across all segments | Low: few products, strong brands | Easy add-on in every shop |

**How parts move today:** the supply chain has tiers, and most businesses both buy and sell. Jashore shops import directly from India and supply wholesalers and shops across Bangladesh. These sell on to smaller shops, repair shops and individual customers. Orders arrive by phone or WhatsApp, often on credit (*baki*), and goods travel to other districts by courier or parcel services.

**Software today:** many shops already pay for billing and inventory apps, but none of these apps connects a shop to the vendors it buys from.

**Open questions to answer on the ground:**

- How many parts shops are in Jashore city and in each upazila, by segment? A street-by-street count of the main parts markets takes 2–3 days.
- How much does a typical small, medium and large shop buy per month? Ask for a range, not an exact figure.
- Who are the 10–20 suppliers that most Jashore shops buy from?

### Who pays and why

The suppliers most likely to pay are the ones without a strong sales force in Jashore. The big brands are the least likely. Official brand channels give each area to one distributor, and that distributor will see you as a threat to its own margin.

**Your vendors are in Jashore; your buyers are across Bangladesh.** Jashore shops import from India and supply the country. They join first as users of the billing app and later switch on selling. Every invoice they send to a shop in another district is a chance to bring that shop into the app. Start the marketplace with these Jashore suppliers and their existing customers, then add Dhaka wholesalers.

| Supplier type | Will they pay commission? | What they want from you | Your pitch |
| --- | --- | --- | --- |
| Dhaka wholesalers and importers (non-genuine and aftermarket parts) | **Most likely** | New shops outside Dhaka without hiring reps | "We bring orders from 50+ Jashore shops; pay 3–5% only on delivered orders" |
| Benapole-area importers of Indian parts | **Likely** | Steady repeat orders and less credit risk | Orders grouped into one weekly shipment, with on-time payment |
| Second-tier brands trying to enter the region (lubricants, batteries, tyres, Chinese easybike parts) | **Likely** | Space on the shelf and visibility | Featured placement on the reorder screen, plus launch campaigns |
| Jashore local distributors and wholesalers | Maybe, as a partner rather than a commission payer | Faster reorders and fewer missed sales | Use your app as their order-taking tool, for a fee per order or a subscription |
| Brand distributors for Bajaj, Hero, Honda and similar | **Unlikely** at first | Protection of their own territory | Approach later with sell-through reports, once you cover many shops |

**How commission is usually structured:**

- A percentage of each delivered and paid order, typically 2–5% in thin-margin parts and higher on fast-moving aftermarket items. This is an estimate; confirm it in your first supplier talks.
- Paid monthly against a statement your app produces from the order records.
- A written agreement saying that commission continues on repeat orders from shops you introduced, for 12 months or more. Without this, a supplier can take a shop off-platform after the first order.

### Weak links and how to fix them

The biggest risk is not technology. It is shops that install the app and then stop billing through it. That leaves you with stale data and no orders.

| Risk | Why it happens | Fix |
| --- | --- | --- |
| **Shops stop using the app** | Billing a walk-in customer is slower than writing on paper; staff skip it when busy | Billing in under 10 seconds; search by local names ("Pulsar clutch plate"); due-collection SMS that brings money back, which is what made khata apps stick |
| **Initial stock entry is too much work** | A shop may hold 1,000–5,000 items with no barcodes | Your team does the first stock count for free; scan supplier invoices to add stock; start with fast movers only |
| **Item names are messy** | The same part goes by five names and three spellings; genuine and copy parts are mixed | Build a master catalog with aliases and fitment; use AI to match free-text names to catalog items, with a person checking low-confidence matches |
| **Shops don't trust you with their data** | Fear that you will show their prices to competitors or the tax office, or sell to their customers directly | Written promise: data is never shared by shop name, only in areas of 5+ shops; no direct selling to their customers; shops can export and delete their data |
| **Suppliers go around you** | After the first order, supplier and shop deal directly to skip the commission | Own the reorder button; group orders and delivery; hold the order and payment records; set commission terms per introduced shop |
| **Suppliers don't pay commission** | Commission is owed after delivery, and you have no leverage | Collect payment from shops yourself (bKash/Nagad or cash on delivery) and pay the supplier net of commission |
| **Credit risk** | Shops expect *baki*; if you sit in the middle of payments you may carry their debt | Never lend your own money early; bring in a bank, NBFI or MFS partner for supplier credit later |
| **Margins are thin** | Parts margins are tight and price competition is fierce | Earn more from aftermarket and fast-moving items; add paid features and featured placement |
| **Too slow to scale** | Each shop needs in-person onboarding | Pick one segment and one area; one field agent per about 40–60 shops; a referral bonus for shops that bring other shops |

### Revenue model and unit economics

At about 100 active shops, each ordering BDT 1.5 lakh a month through you at 3% commission, revenue is about BDT 4.5 lakh a month. That covers a small Jashore team. Real scale comes from expanding across Khulna division.

**Revenue lines, in the order to switch them on:**

1. **Commission on orders sent through you** (from about month 3): 2–5% of each delivered order. This is the main income.
2. **Featured placement for suppliers** (from about month 6): suppliers pay to appear first on the reorder screen, or to run a launch offer.
3. **Premium app features** (from about month 6, at BDT 300–800 a month per shop): more than one branch or user, due-reminder SMS above a free limit, profit reports, Mushak/VAT-ready invoices.
4. **Delivery and grouping fee** (once order volume justifies it): one weekly consolidated shipment from Dhaka or Benapole.
5. **Credit referral** (from about year 2): a fee from a bank, NBFI or MFS partner for supplier credit or buy-now-pay-later offered to shops.
6. **Area demand reports** (from about year 2, with 200+ shops): monthly reports for brands and distributors showing which parts sell in which area, never by shop name.

**Monthly scenarios (estimates, BDT):**

|  | Pilot | Jashore base | Khulna division |
| --- | --- | --- | --- |
| Active shops | 40 | 100 | 400 |
| Orders through you per shop | 75,000 | 1,50,000 | 2,00,000 |
| Total order value | 30 lakh | 1.5 crore | 8 crore |
| Commission rate | 2.5% | 3% | 3.5% |
| Commission revenue | 75,000 | 4.5 lakh | 28 lakh |
| Team and running cost | about 60,000 | about 1.75 lakh | about 8 lakh |
| Monthly surplus before your own salary and development | about 15,000 | about 2.75 lakh | about 20 lakh |

**Assumptions:** an average shop buys about BDT 5 lakh a month in parts, and you capture 15–40% of that. One field agent costs about BDT 25,000 a month and handles 40–60 shops. Costs include support staff, SMS, servers, and delivery coordination once volume justifies it. Development is your existing team's time and isn't counted here.

These scenarios assume local retail shops. Jashore suppliers sell to the whole country, so their order values are likely far higher. Redo the numbers once you know a typical Jashore supplier's monthly sales to other districts.

The one number that decides everything is **orders per shop**. Two things raise it: reorder suggestions that are right, and prices that beat what the shop pays today. Test both with 10 shops before you hire anyone.

### Product: what to build first

Build the shop app first, on both phone and web. Turn on vendor features once 20–30 shops are active. Every account is one business that can both buy and sell, because big shops import and then resell to smaller ones. Shops already pay for similar apps, so yours must match them on billing and stock, and your team should move their existing data across for free.

**Version 1 (about 8–10 weeks with your team):**

- [ ] Phone app (Android first) and a full web app on the same account, Bangla-first; works offline and syncs when the internet returns
- [ ] Fast billing: search by local name, part number or bike model; thermal-printer and WhatsApp receipts
- [ ] Separate retail, repair-shop and wholesale prices for each item, because big shops sell to all three
- [ ] Due tracking for customers, repair shops and other shops, with automatic SMS reminders and bKash/Nagad payment links
- [ ] Invoice links: each bill goes to the buyer by WhatsApp or SMS as a link where they can see it, pay dues and reorder. This is how shops in other districts discover the app
- [ ] Parcel tracking for orders sent outside Jashore: courier, booking number and status, visible to the buyer
- [ ] Stock in from supplier invoices: photograph the invoice, AI reads the lines, the owner confirms
- [ ] Low-stock alerts and a suggested reorder list based on sales speed
- [ ] Daily summary: sales, profit, cash in hand, dues collected
- [ ] More than one user (owner plus salesman), with salesman limits
- [ ] Import items, stock and dues from the shop's current app or Excel, done by your team

**Version 2, once 20–30 shops are active (the money layer):**

- [ ] Selling switched on: big shops publish their stock and prices to other shops in the app
- [ ] "Request price" from the reorder list: several vendors quote, and the shop picks one
- [ ] Order tracking, delivery confirmation and a vendor commission statement
- [ ] Vendor and rep tools: incoming orders, stock confirmation, invoices, rep orders and collections
- [ ] Vendor credit through a partner, once there is a payment history

**The data layer (your real asset):**

- A master parts catalog: part, brand, genuine or copy, part numbers, the vehicle models it fits, and local name aliases.
- Every shop item is linked to a catalog item. AI suggests the match, and a person on your team checks matches the AI is unsure about.
- With clean links you can see sell-through by part, model and area. Messy names make the data worthless, so put real effort here from day one.

**Technical notes:** A Laravel API with a React web app and a React Native phone app, sharing one account and data model, fits your stack. Use a multi-tenant setup with one shared catalog and private shop data. Offline storage must hold up through power cuts. Keep an append-only log of each stock movement, so sell-through numbers can be trusted.

### Vendor marketplace: keeping everyone on the platform

You can't stop shops, vendors or reps from calling each other. You can make ordering through the app cheaper, faster and safer than going around it, so leaving costs more than your 2–3% commission. Aim for 70–80% of orders through the app, not 100%.

#### Rules to set from day one

1. **The shop never pays more in the app.** Commission comes from the vendor and is never added to the shop's price.
2. **Price parity.** A vendor may not offer a platform shop a lower price off the app. Put this in the vendor agreement.
3. **No-bypass clause.** Commission applies for 12 months on sales to any shop the platform introduced to that vendor, through any channel. It is hard to enforce, but it sets expectations and gives you grounds to act.
4. **Low, success-only commission.** 2–3%, charged only on delivered and paid orders, with a lower rate for high-volume vendors. Keep it below what a vendor spends on reps and chasing payments.

#### For shops: make the app the easiest way to buy

1. **Stock updates itself.** Goods ordered in the app go straight into stock when received. Off-app purchases have to be typed in by hand. This is your strongest lever, because the shop already runs billing in your app.
2. **Compare more than price.** Show price, delivery time, credit terms, return policy, genuine or copy, and vendor rating side by side.
3. **You handle problems.** Wrong part, damage, late delivery or a return: you fix it, but only for app orders.
4. **Credit only through the app.** Later, partner credit or buy-now-pay-later works only on app orders, and the limit grows with app order history.
5. **Cashback.** 0.5–1% back on app orders, paid from your commission, usable on the next order or on premium features.
6. **One delivery from many vendors.** Group a shop's orders from several vendors into one delivery, cheaper than each vendor sending its own.

#### For vendors: give them what they can't get alone

1. **Guaranteed payment.** You collect from the shop by bKash, Nagad or cash on delivery and pay the vendor within a fixed number of days. Chasing *baki* is their biggest pain; off-app they carry it themselves.
2. **Demand only the app can bring.** Price requests from many shops arrive only in the app. Ranking depends on app sales, fill rate and rating, so vendors who move shops off-app slide down the list.
3. **Free business tools.** Order management, invoices, a stock and price list, shop ledgers, and a dashboard of their reps' performance.
4. **Paid visibility.** Featured placement and launch offers, but only for vendors in good standing.

#### For sales reps: make the app their tool, not their rival

1. **Rep app.** Reps place orders, log collections and check in at shop visits in the app. Every rep order still earns you commission.
2. **The vendor counts only app orders toward targets.** Pitch it to vendor owners as control: they see real visits, orders and cash collected, with no fake visits and no missing cash. The vendor then makes its reps use the app.
3. **Rep bonus from you.** A small bonus for each new shop a rep brings onto the app and for each app order above a monthly threshold.
4. **Fast incentive pay.** Reps see their own sales and incentive in the app, so they want orders recorded there.

#### Spot leakage and nudge it back

1. **Use the shop's own stock data.** When stock arrives from a known vendor with no matching app order, flag it. The billing app shows you this; no other marketplace can see it.
2. **Nudge the shop, never punish it.** "You bought this from Vendor X off the app; order it here next time and get 1% back."
3. **Check vendors monthly.** Compare each vendor's app sales with shops' stock-in records. If off-app sales stay high, first lower the vendor's ranking, then remove promotions, then apply the no-bypass clause.
4. **Don't rely on hiding phone numbers.** In Jashore, shops and vendors already know each other. Win on value, not secrecy.

#### Order to roll these out

| When | Levers |
| --- | --- |
| From the first marketplace order | Shop never pays more, price parity, stock updates itself, guaranteed vendor payment, rep app |
| After 50+ active shops | Vendor ranking, cashback, grouped delivery, leakage checks |
| After 6+ months of order history | Credit through the app, paid visibility, no-bypass enforcement |

### Competition and lessons

Shops in Jashore already pay for billing and inventory apps, but none connects them to the vendors they buy from. That gap is your opening. The lesson from similar companies is that bookkeeping apps grow fast but earn little. The money comes from the ordering and credit built on top.

| Company | What it does | Lesson for you |
| --- | --- | --- |
| Hishabee, TallyKhata (Bangladesh) | Free or cheap bookkeeping, due-tracking and stock apps for small shops | Shops already know these apps, so your app must beat them on parts-specific features, not on basic billing |
| ShopUp / Mokam (Bangladesh) | Business-to-business buying and credit for small grocery shops | Proof that small shops in Bangladesh will reorder through an app when price, delivery and credit are better |
| Khatabook, OkCredit (India) | Free digital khata used by millions of shops | Huge adoption, but they struggled to earn from software alone and moved to payments and lending |
| Koovers (India) | Business-to-business parts supply for garages and parts shops; later bought by Schaeffler, a large parts maker | Parts distribution built on catalog and fitment data can attract big industry buyers |
| Boodmo (India) | Online car-parts marketplace with a deep fitment catalog | The catalog that maps parts to vehicle models is the moat, and it takes years to build |

These company details come from general knowledge and may be out of date. Check each company's current status before you quote them to investors or suppliers.

**Your real competitors in Jashore** are the billing apps shops already pay for, paper khata, and WhatsApp orders to reps. To win shops that switch, move their data across for free and give the first months free. Vendor ordering is what none of those apps offer.

### Go-to-market in Jashore

Win one street before you try to win the city. Shop owners copy whoever is most respected in their market, so the first 5–10 shops matter more than any ad.

1. **Map the market.** List every parts shop in the main clusters, with segment, rough size and main suppliers. This list is your sales pipeline.
2. **Recruit the respected shops first.** Start with 2–3 well-known owners, and the traders' association leader if there is one. Give them premium free for life and ask for introductions.
3. **Set up for free.** Your team counts each shop's stock, loads it, trains the salesman and stays for the first two busy days.
4. **Hire a local field agent.** Ideally someone who has worked at a parts shop or a mechanic's workshop and already knows the owners. Pay a base salary plus a bonus per shop that is still active after 30 days.
5. **Line up vendors early.** Talk to them now, but sign them only once 20–30 shops are active. Start with the big Jashore shops that import from India: they will already be your users.
6. **Run reorder days.** Once a week, review the reorder list with each shop and send their order. Make it a habit before you make it a feature.
7. **Use referrals.** Offer one month of premium, or a delivery credit, for each shop that brings in another active shop.
8. **Expand.** Follow your Jashore suppliers' customer lists. Recruit next in the districts where they send the most invoices, starting with shops that already receive invoice links. Add the easybike segment after 50 active Jashore shops.

**What to say to shops (one line):** "Free billing and due collection, faster than your khata, and we find you cheaper stock when you run low." Avoid the word *data* in the pitch.

### Legal and trust basics

Put the data promise in writing before the first shop signs up. Trust is the product as much as the app is. This is a general checklist, not legal advice; have a local lawyer review the agreements.

- **Shop agreement in Bangla, one page:** who owns the data (the shop), what you may use it for (only for that shop's service and area reports without shop names), no sharing with tax authorities except when the law requires it, and the shop's right to export and delete its data.
- **Supplier agreement:** commission rate, the event that earns commission (delivered and paid), the monthly statement, the commission period for shops you introduced, and terms for disputes and returns.
- **Data protection:** Bangladesh's personal-data rules have been changing recently. Check the current law, especially on storing end customers' phone numbers for due SMS.
- **Company basics:** trade license, TIN and VAT registration, and VAT treatment of commission income, which is a service.
- **Invoices:** if a shop is VAT-registered, check whether the app's invoices meet NBR Mushak requirements before you promise "VAT-ready".
- **Money flow:** if you collect shop payments and pass them to suppliers, check bKash and Nagad merchant terms and whether this needs a payment license. Selling as a reseller (buying and reselling) is an alternative, but it needs working capital.

### 90-day plan

> **Note:** Parts 2 and 3 replace the timing below. Vendor ordering now starts in Phase 2, from about week 23, once 20–30 shops are active.

*Three gates decide whether to keep going by day 90*

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 440}}}%%
flowchart TD
    w1["Weeks 1–2: Validate<br/>Map every parts shop in the main clusters, interview 20 shops and 5 suppliers<br/>Draft the shop data promise and the supplier commission terms"]
    g1{{"Go if half the shops want app-based due collection and 2+ suppliers accept 3%"}}
    w2["Weeks 3–8: Build and pilot<br/>Build version 1 on phone and web: billing, dues, stock, low-stock alerts<br/>Load the motorcycle parts catalog with fitment and local names<br/>Set up 10 pilot shops for free and visit them every week"]
    g2{{"Go if 8 of 10 pilot shops bill daily and 70% of their sales go through the app"}}
    w3["Weeks 9–13: First orders<br/>At 20–30 active shops, switch on vendor ordering, starting with big importing shops<br/>Hire the first field agent and grow to 30 active shops<br/>Send first orders, deliver, collect payment, issue the first commission statement"]
    g3{{"Day 90: 30 active shops, BDT 50,000+ in orders per shop, first commission paid"}}
    after["After day 90<br/>Grow to 100 shops in Jashore, then add easybike parts and nearby districts"]
    w1 --> g1 --> w2 --> g2 --> w3 --> g3 --> after
    classDef key fill:#e6f0fb,stroke:#2f6fd0,stroke-width:2px,color:#111
    class g3 key
```

Each gate is a stop-or-continue check. If a gate fails, fix the cause, whether that is the hook, the catalog or the supplier terms, before you spend on the next phase.

### Validation questions and metrics

Talk to 20 shops and 5 suppliers before you write production code. If fewer than half the shops say they would switch from paper for due collection, rethink the hook.

**Ask shop owners:**

- How do you track sales, stock and dues today? What goes wrong?
- How much money is stuck in dues right now, roughly? How do you chase it?
- How often do you run out of a part a customer asked for? What do you do then?
- Who are your top 3 suppliers? How do you order, and how long does delivery take?
- Would you order through an app if the price was the same or lower and delivery was on time?
- What would stop you from putting your stock in an app?

**Ask suppliers:**

- How many Jashore shops do you sell to now? How do you reach new ones?
- What does a sales rep cost you per shop per month?
- Would you pay 3% on delivered orders from new shops? From existing ones?
- What is your biggest problem with small shops: payment, returns, or order size?

**Metrics to track weekly:**

| Metric | What it tells you | Target by day 90 |
| --- | --- | --- |
| Shops billing at least 5 days a week | Whether the hook works | 30 or more |
| Share of a shop's sales billed in the app | Whether the data can be trusted | 70% or more at pilot shops |
| Reorder lists turned into orders | Whether your reorder suggestions are useful | 30% or more |
| Order value through you per shop per month | Revenue driver | BDT 50,000 or more |
| Supplier fill rate and delivery time | Whether suppliers deliver | 90% of items filled; 3 days or less |
| Commission collected vs owed | Whether suppliers pay | 95% or more |
| Shops still active after 30 days | Retention | 70% or more |

---

## Part 2: Phase 1 product plan

Phase 1 builds the shop app on phone and web: billing, stock, dues, purchases and a shared parts catalog for Jashore parts shops. A pilot ships in about 10 weeks and the full phase in about 22. Every record is built so the vendor marketplace can be added later without moving any data.

### What Phase 1 must achieve

Phase 1 succeeds when shops run their whole trading day in the app: every sale, purchase, payment and due. Reaching the targets below opens Phase 2, the vendor marketplace. The business case and marketplace plan are in [Part 1](#part-1-business-analysis).

| Goal | How it's measured | Target at the end of Phase 1 |
| --- | --- | --- |
| Active shops | Shops billing on at least 5 of the last 7 days | 20–30 or more, including 5+ big Jashore suppliers |
| Sales billed in the app | Share of a shop's sales billed in the app, checked against the daily cash count | 70% or more |
| Shops kept | Shops still active 30 days after setup | 80% or more |
| Dues in the app | Active shops with every party's due entered | All of them |
| Network started | Pairs of businesses trading through linked ledgers | 15 or more |
| Invoice links | Share of invoices to parties sent as links | 30% or more |
| Catalog coverage | Share of sales value from items linked to the master catalog | 80% or more |
| Counter speed | Median time for a 3-item walk-in sale | 20 seconds or less |
| Reliability | Crash-free sessions; documents lost | 99.5% or more; none |
| Support | Median first reply during shop hours | 15 minutes or less |

### Product principles

Every screen follows these ten rules. When a design breaks one, the design changes.

1. **Faster than paper.** A 3-item walk-in sale takes under 20 seconds, and any daily task is at most 3 taps from the home screen.
2. **Never block a sale.** No stock, no customer name or no internet never stops a bill; the app flags the problem for later.
3. **Works offline, always.** Every daily task works without internet and syncs later. Nothing typed is ever lost.
4. **Speaks the shop's language.** Bangla first, with the words shopkeepers actually use, chosen with them rather than translated.
5. **We do the setup.** Our team imports items, stock and dues, so no shop starts with an empty app.
6. **Simple first, power when needed.** Godowns, VAT, price levels and landed cost stay hidden until a shop switches them on.
7. **Money is exact.** Every total, due and stock number can be traced to the entries behind it.
8. **The data belongs to the shop.** Everything exports at any time, and data is never locked behind a payment.
9. **Every feature earns daily value.** If it doesn't save time or bring money in, it waits.
10. **Built for what comes next.** Every record is designed so the marketplace sits on top without moving data.

### Who uses it

Phase 1 serves three kinds of business and four kinds of staff. Big suppliers come first, because they bring their buyers with them.

| User | Typical day | What they need most |
| --- | --- | --- |
| Big supplier (imports from India, sells across Bangladesh) | Dozens of large invoices to parties in many districts, parcels, collections, imports | Fast bulk invoices, party ledgers and statements, credit limits, parcel tracking, landed cost, staff control |
| Retail parts shop | Many small walk-in sales, some credit to mechanics | 20-second billing, search by bike model, due reminders, simple stock |
| Repair shop | Buys parts for jobs, bills customers for parts and labour | Simple billing with service charges, purchase records |
| Owner | Checks sales, cash and dues, approves discounts, often away from the counter | Daily summary on the phone, activity log, profit |
| Counter salesman | Bills customers all day | Speed, big buttons, no accounting words |
| Accountant or manager (big suppliers) | Enters purchases, sends statements, reconciles | Web app with keyboard shortcuts, reports, exports |
| The shop's buyers, before they join | Receive invoices and statements | Invoice links: see the bill and balance, pay, join free |

### Key flows and speed targets

These eight flows make up most of a shop's day. Each target is timed with real shopkeepers on a low-cost phone, and no release ships if a flow gets slower.

| Flow | Steps | Target |
| --- | --- | --- |
| Walk-in sale (phone) | Sell → type 2–3 letters or tap a recent item → quantity → repeat → Cash → Save and print | 3 items in 20 seconds |
| Party sale on credit (web) | New-invoice shortcut → type party name or phone → item code or scan, quantity, Enter for each line → Save → share link | 20 lines in 2 minutes |
| Find a part for a bike | Search → tap the bike model → parts in stock that fit, with rack location | 5 seconds |
| Receive a payment | Party → Receive → amount → method → Save; receipt shared automatically | 10 seconds |
| Send a due reminder | Today's collection list → Remind → WhatsApp or SMS opens with the amount and a statement link | 5 seconds per party |
| Purchase by photo | Purchase → photograph the supplier's bill → check the matched lines → Save | 20 lines in 1 minute |
| Add a new item | While billing: quick add with name and price; or search the catalog by bike → tap the part → set price | 10 seconds; 20 seconds |
| Daily closing | Close day → count cash by note → difference shown → Save; summary goes to the owner | 2 minutes |

On the web app, every main action has a keyboard shortcut (new sale, new purchase, receive payment, search), and every form can be completed without a mouse.

### Sales and billing

Billing is the habit that holds everything else together. If a shop bills every sale in the app, stock, dues and reports follow by themselves. Releases 1.1, 1.2 and 1.3 are described in the roadmap.

| Feature | What it does | Release |
| --- | --- | --- |
| Counter sale | Search as you type by name, code, part number or bike model, in Bangla, English or Banglish; recent and favourite items; walk-in customer by default; split payment across cash, bKash, Nagad, card and due; save and print or share in one tap | 1.1 |
| Party invoice | Pick a party and their price and last price fill in; large invoices (100+ lines) with full keyboard entry on web; line and invoice discounts; notes | 1.1 |
| Hold bills | Park a bill, serve the next customer, resume any held bill | 1.1 |
| Service lines | Labour or fitting charges as non-stock lines, for repair shops | 1.1 |
| Returns and exchanges | Linked to the original invoice; the item goes back to stock or to damaged; refund as cash or as credit to the party | 1.1 |
| Edit and void | Every edit keeps the previous version; void with a reason; nothing is ever deleted; the owner is alerted when a printed bill is changed | 1.1 |
| Invoice series | A separate number series per device and branch, so numbers never clash offline | 1.1 |
| Price levels | Retail, repair-shop, wholesale and special prices per item; each party has a level; the last price given to that party shows on every line | 1.2 |
| Quotations | A price quote shared as a link or PDF, turned into an invoice in one tap | 1.2 |
| Challans and parcels | Delivery challan; courier or parcel service, booking number, packages, who pays freight; status visible to the buyer | 1.2 |
| Tax and rounding | Round bills to the nearest taka (optional); VAT inclusive or exclusive, off by default | 1.2 |
| Phone orders | Record a party's order, reserve the stock, invoice in full or in parts as goods go out | 1.3 |
| Serial and warranty | Record serial numbers for batteries and electrical parts; find a warranty by serial or phone number | 1.3 |

### Parties, dues and payments

The due ledger is the most valuable thing a shop puts in the app, and the hardest to leave. Once every party's balance lives here, the app is the shop's memory of who owes what.

| Feature | What it does | Release |
| --- | --- | --- |
| Parties | One list of customers and suppliers, where a party can be both: phone, district, address, type (mechanic, retailer, wholesaler), price level, credit limit, payment terms, opening balance | 1.1 |
| Party ledger | Running balance with every invoice, payment and return; a statement for any period as a PDF or link | 1.1 |
| Receive and pay | Cash, bKash, Nagad, bank or cheque; settles the oldest invoices first unless chosen otherwise; receipt shared automatically | 1.1 |
| Due reminders | One tap sends a polite Bangla reminder with the amount and a statement link, by WhatsApp or SMS | 1.1 |
| Cash and expenses | Balances for cash, bank, bKash and Nagad; transfers between them; expenses by category | 1.1 |
| Today's collection list | Who to call today, sorted by amount and days overdue, with a call button | 1.2 |
| Credit limits | A warning at billing when a party is over limit or overdue; the owner can make it a hard stop | 1.2 |
| Dues ageing | Dues split into 0–30, 31–60, 61–90 and 90+ days, by party and by district | 1.2 |
| Daily closing | Count cash by note, see the difference against the system, record the reason | 1.2 |
| Duplicate parties | Spot duplicates by phone number and merge them with their full history | 1.2 |
| Automatic reminders | A schedule per party (for example 3 days after the due date, then weekly), controlled by the owner, with quiet hours | 1.3 |
| Cheques | Post-dated cheque register with deposit-day reminders and bounce handling | 1.3 |
| Field collections | Staff record collections away from the shop; the owner confirms them | 1.3 |

### Stock and purchases

Stock stays right without a big counting day. Sales and purchases move it automatically, and small daily counts fix the rest.

| Feature | What it does | Release |
| --- | --- | --- |
| Items | Bangla and English names, shop code, part numbers, brand, quality (genuine, OE, aftermarket, local), bikes it fits, units, cost, prices, low-stock level, rack location, photos; linked to the master catalog where possible | 1.1 |
| Quick add | Create an item mid-bill with just a name and price; fill in the details later from a "needs details" list | 1.1 |
| Add from catalog | Search the master catalog by bike or part; tap to add with fitment and part numbers filled in | 1.1 |
| Units | A base unit plus alternates with conversion: piece, pair, set, box of 10, dozen, litre | 1.1 |
| Stock movements | Every sale, purchase, return, count and transfer moves stock; each item shows its full history | 1.1 |
| Purchases | Supplier bill with lines, freight and other costs, paid or on due | 1.1 |
| Costing | Weighted average cost; profit on each sale uses the cost at that moment | 1.1 |
| Negative stock | Allowed so sales never stop; flagged on a daily fix list | 1.1 |
| Purchase by photo | Photograph a supplier's bill; AI reads the lines and matches them to the shop's items; the owner checks one screen | 1.2 |
| Landed cost | Spread transport, clearing-agent, duty and other import costs across a purchase by value or quantity; purchases in Indian rupees with an exchange rate | 1.2 |
| Purchase returns | Return goods to a supplier and adjust their ledger | 1.2 |
| Stock counts | Guided counts one rack or category at a time, with a difference report; a full count for year end | 1.2 |
| Godowns and branches | Stock per location and transfers between them | 1.2 |
| Barcodes | Scan manufacturer barcodes with the camera or a scanner; print labels for items without one | 1.2 |
| Dead stock | Items not sold in 90 or 180 days, with the money tied up in them | 1.2 |
| Reorder suggestions | Days of stock left, from sales speed and supplier lead time; one list of what to buy | 1.3 |

### Catalog

The master catalog is the platform's long-term asset: one clean record per part, with the vehicles it fits and every name shops use for it. Shops get it as a time-saver now, and the marketplace needs it later to compare vendors on the same part.

| Layer | Owned by | Holds |
| --- | --- | --- |
| Master catalog | The platform's catalog team | Part types, brands, vehicle models, and master parts with part numbers, fitment, aliases, quality, photos and which parts can replace each other |
| Shop items | Each shop, privately | The shop's own names, codes, prices, cost, stock and rack location, each linked to one master part where possible |

**What a master part holds:** part type (for example Brakes → Brake shoe), brand and quality (genuine, OE, aftermarket, local). It also holds the manufacturer's part number and other known numbers, and the vehicles it fits (make → model → variant, with year range). Aliases cover Bangla, English and Banglish names, including common misspellings. Each master part also has its unit and pack size, photos, the parts it can replace, and a status of draft or verified.

**How shop items get linked:**

1. An exact part number or barcode match links automatically.
2. Name, alias and fitment matches are ranked by AI and link automatically above a high confidence level.
3. Medium-confidence matches become a suggestion the shop confirms with one tap, or the catalog team reviews.
4. With no match, a draft master part is created from the shop item for the team to verify.
5. Every confirmed link adds the shop's wording as a new alias, so matching improves with each shop.
6. When a linked buyer accepts a supplier's invoice, the pairing of the two shops' items is saved and strengthens both links.

**Seeding plan:** start with motorcycle parts. Cover the 15–20 bike models most common in Bangladesh and about 2,000 fast-moving parts across them. Build it from brand and dealer parts lists, the first shops' imported item lists, and photos of packaging and part numbers taken by the field team. Add easybike next, then truck and bus.

**What shops get from it:** setup in minutes instead of days, search by bike model at the counter, and "also fits" suggestions when an item is out of stock, so the sale isn't lost. Invoices also come out cleaner, with part numbers.

**Rules:** master part IDs never change and are never reused, and a merged duplicate leaves a redirect. A shop never sees another shop's items, prices or stock, only the master catalog. One or two catalog staff work from week 1, with an admin tool for the review queue, merges and bulk edits. Their target is the catalog-coverage goal at the top of this part.

### Business network: invoice links and linked ledgers

Before the marketplace exists, Phase 1 already moves trade between shops into the app. A supplier's invoice becomes the buyer's purchase entry, and both sides see the same balance. This is the strongest reason for both shops to stay, and it is what the marketplace is built on.

*One invoice updates both shops: the seller's sale becomes the buyer's purchase*

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 440}}}%%
flowchart TD
    subgraph seller["Seller: Jashore supplier"]
        invoice["Creates an invoice<br/>Stock out, buyer's due up"]
    end
    subgraph buyer["Buyer: shop in another district"]
        onapp{"Buyer on the app?"}
        link["Opens the link<br/>Sees the bill, balance and how to pay<br/>Invited to join free"]
        inbox["Purchase inbox<br/>One tap: purchase bill, stock in, supplier due<br/>No typing needed"]
    end
    ledger["Matched ledger: the same balance on both sides<br/>A payment recorded by one shop is confirmed by the other<br/>No more month-end arguments over whose hisab is right"]
    invoice -->|"invoice link"| onapp
    onapp -->|"no"| link
    onapp -->|"yes"| inbox
    invoice --> ledger
    inbox --> ledger
    classDef key fill:#e6f0fb,stroke:#2f6fd0,stroke-width:2px,color:#111
    class ledger key
```

A buyer who isn't on the app yet still gets a working link that invites them to join. Once they join, every later invoice from that supplier lands in their inbox.

1. **Invoice link (1.1).** Every invoice can go out by WhatsApp or SMS as a secure link. The buyer sees the bill, their current balance, the shop's bKash, Nagad and bank details, and a PDF, without logging in. The page invites them to use the app free to record purchases automatically.
2. **Statement link (1.1).** The same for a party's full statement over any period.
3. **Linked businesses (1.2).** When a party's phone number belongs to a business on the app, the seller offers a link and the buyer accepts it once.
4. **Purchase inbox (1.2).** Invoices from linked suppliers arrive in the buyer's inbox, and one tap creates the purchase, updates stock and updates the supplier's balance. Items are matched once; after that, matching is automatic. The buyer can reject a bill with a reason, and the seller fixes it.
5. **Matched ledger (1.2).** Both businesses see one running balance. A payment recorded by one side appears for the other to confirm, and a mismatch points to the exact entry.
6. **Parcel status (1.2).** The courier and booking number appear on the buyer's purchase.
7. **Price lists (1.3).** A supplier publishes chosen items with wholesale prices as a link or an image for WhatsApp, and linked buyers see the current list in the app. Ordering from it arrives with the marketplace in Phase 2.
8. **Invite rewards (1.3).** When a buyer joins through an invoice link, both shops get a free premium month.

**Built in for Phase 2:** every business link records how the relationship started (existing customer, invoice link or marketplace) and when. That lets the marketplace charge commission only on marketplace orders, as planned.

### Owner control and reports

Owners stay for control. They see every sale, discount, edit and taka from anywhere, which no paper khata or cash box can give them.

| Feature | What it does | Release |
| --- | --- | --- |
| Owner home | Today's sales, profit, cash in hand, collections, new dues and expenses, on the phone from anywhere | 1.1 |
| Roles | Owner, manager, salesman and accountant roles; a field-rep role is reserved for Phase 2 | 1.1 |
| Staff PINs | Each staff member logs in with a PIN on the shared counter device, and every action carries their name | 1.1 |
| Basic reports | Sales by day, item and party; dues; stock value; Excel and PDF export of every list | 1.1 |
| Detailed permissions | Limits on discounts, price changes, selling below cost, editing or voiding bills, and seeing cost and profit | 1.2 |
| Activity log | Every create, edit and void: who, when, which device, before and after | 1.2 |
| Risk alerts | The owner is alerted to bills edited after printing, large discounts, sales below cost and cash differences at closing | 1.2 |
| Full reports | Profit by item, party and staff member; purchases by supplier; expenses; cash flow; top items by bike model; dues ageing | 1.2 |
| Approvals | A salesman asks for a bigger discount, and the owner approves on the phone | 1.3 |
| Daily summary message | A closing summary to the owner on WhatsApp every night | 1.3 |
| Year-end pack | Profit and loss, stock value and dues summary for the accountant | 1.3 |

### Printing, sharing and devices

Every shop has a phone and many have a counter PC. The app prints and shares on whatever they have, and Bangla prints correctly.

- **Phones:** Android 8 or newer with 2 GB of RAM is the floor every release is tested on. iPhone follows from the same React Native code once Android is stable.
- **Computers:** the web app runs in any current browser on a counter PC or laptop, with full keyboard use.
- **Thermal printers (1.1):** 58 mm and 80 mm Bluetooth and USB receipt printers. Most low-cost models have no Bangla font, so receipts are drawn as an image at the printer's width (384 dots for 58 mm, 576 dots for 80 mm) and printed as graphics. Test the five printer models most common in Jashore before the pilot.
- **A4 and A5 (1.1):** invoices, challans and statements with the shop's logo, address and terms, printed from the web app.
- **Sharing (1.1):** PDF, image or link to WhatsApp, Messenger or SMS through the phone's share menu, at no cost to the shop.
- **Barcodes (1.2):** scanning with the phone camera; USB and Bluetooth scanners on web and Android; labels on label printers or A4 sticker sheets.
- **One-click printing from the web:** the browser's print dialog in 1.1; later, an optional small desktop helper that prints without the dialog.
- **Recommended kit:** advise shops on a tested phone, printer and scanner, and offer them at cost with an annual plan.

### Why shops never leave

Shops stay when leaving would cost them money, time and control they can't get anywhere else. Every lever below is earned through daily value. None of them holds data hostage: one "they kept my data" story in a Jashore market would lose more shops than any lock-in keeps.

**Reasons to stay, built into Phase 1:**

| Lever | How it works | Release |
| --- | --- | --- |
| Their money is here | Every party's due, payment history and statement lives in the app. Reminders bring cash in faster, and a monthly message shows how much they collected | 1.1; message in 1.3 |
| Their trade partners are here | Linked ledgers and the purchase inbox: leaving would mean typing every purchase again and arguing over balances with every linked supplier and buyer | 1.2 |
| Data that gets smarter | Last price per party, reorder suggestions, best sellers by bike model and profit per item all come from the shop's own history. The data exports at any time; the intelligence built on it does not | 1.2–1.3 |
| A daily routine | The day starts with today's collection list and ends with the cash count and summary | 1.2 |
| Owner control | Activity log, staff limits and alerts; leaving means trusting the cash box again | 1.2 |
| The fastest counter | Speed targets, offline use and held bills: no app a shop could switch to should bill faster | 1.1 |
| Their public face | Invoices, statements and price lists carry the shop's name and logo through the app | 1.1–1.3 |
| Local people | A Jashore field team and Bangla WhatsApp support during shop hours | 1.1 |
| Free core | The core app is free forever, so price is never a reason to switch | 1.1 |
| Founding shops | The first 50 shops get premium free for life and a monthly say in what gets built | 1.1 |
| Steady new value | A visible improvement every two weeks, announced in Bangla in the app, with the marketplace, delivery and credit still to come | Ongoing |

**Reasons shops usually quit an app, and how Phase 1 removes each:**

| Reason to quit | How Phase 1 removes it |
| --- | --- |
| Billing is slower than paper at rush hour | 20-second sale target, recent items, held bills, offline billing |
| Too much setup and typing | Our team imports everything; quick add while billing; purchase by photo |
| Stock numbers go wrong, so they stop trusting it | Rack-by-rack counts, a daily fix list, full history behind every number |
| Staff won't use it | Salesman screens with no accounting words, PIN login, training, simple mode |
| Internet or power cuts | Works offline and syncs later; nothing typed is lost |
| Fear of the tax office or data leaks | Written data promise, no sharing, owner-only exports, a plain Bangla privacy page |
| A bug costs money or data | Tested money maths, nightly integrity checks, backups; nothing is ever hard-deleted |
| Price rises or surprise charges | Free core forever, plain pricing, data never locked |
| Support is far away or slow | Local team, 15-minute WhatsApp replies during shop hours, visits |
| A competitor has a feature we lack | A feature checklist against the three apps Jashore shops use most, reviewed monthly |
| A phone is lost or stolen | Log in on a new phone and everything is there; the lost one is logged out remotely |

**When a shop goes quiet:** the health score (see onboarding) flags it the same day. The field agent calls, then visits within 48 hours, and every lost shop's reason is recorded and reviewed monthly.

### Setup, onboarding and support

No shop should ever face an empty app. Our team sets each shop up in one visit, then supports it closely for the first two weeks.

**Setup visit:**

1. **Before the visit:** collect the export from their current app, their Excel files, or photos of item lists and the due khata.
2. **On the visit (60–90 minutes):** install the app on the owner's phone and the counter PC, create the business, add staff with PINs, connect the printer and print a test bill.
3. **Dues first:** our team enters every party's opening due, because that is the shop's money and the first thing they check.
4. **Items and stock:** imported with a column-mapping tool that shows a preview before saving, with no big counting day. Missing items are added while billing, and guided rack-by-rack counts fix stock over the first month.
5. **Training (30 minutes):** billing, receiving a payment and sending a reminder. A one-page Bangla cheat sheet stays at the counter.
6. **First two weeks:** a daily WhatsApp check-in and visits on day 3 and day 10. Anything that slows the shop down goes to the top of the fix list.

**Switching from another app:** we import their data, and they can run both apps side by side for a week. We also give free premium months to match what is left of their current subscription.

**Activation milestones tracked for every shop:** first bill on setup day; all dues entered in week 1; bills on 5 days in week 1; first reminder sent; first purchase entered; first invoice link sent; the owner opens the daily summary 5 times.

**Shop health score:** calculated daily from billing days, bills per day against the shop's normal level, sync errors and support requests. A shop that turns red gets a call the same day and a visit within 48 hours.

**Support:** a help button on every screen opens a 30-second Bangla video or a WhatsApp chat with our team. Support runs during shop hours on every day the markets open, with a first-reply target of 15 minutes. Planned downtime is announced in the app a day ahead.

### Pricing in Phase 1

The core app is free forever, so price is never a reason to leave. Phase 1 earns only from optional premium features, and marketplace commission starts in Phase 2.

| Plan | Price | What it includes |
| --- | --- | --- |
| Free | ৳0, forever | Unlimited bills, items and parties; one location; owner plus two staff; invoice and statement links; manual reminders; basic reports; exports; a monthly SMS allowance |
| Business | ৳300–800 a month (test the price with pilot shops) | Several locations and godowns, unlimited staff, detailed permissions and alerts, automatic reminders, WhatsApp daily summary, full reports, landed cost, barcode labels, priority support |
| Founding shops | Free for life | Everything in Business for the first 50 shops, in return for feedback and referrals |
| SMS packs | Close to cost | SMS beyond the monthly allowance |

**Rules:** if a payment fails, only premium features pause; billing, dues and all data keep working. Annual plans get two months free. Nothing in Phase 1 charges for trade between shops.

### Technical architecture

One Laravel core serves the phone app, the web app, buyers' invoice pages and the internal admin console. Each business area is a separate module inside it, so Phase 2 adds modules rather than rewriting Phase 1.

*One Laravel core serves every app; Phase 2 adds modules, not rewrites*

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 440}}}%%
flowchart TD
    subgraph apps["Apps"]
        phone["Phone app<br/>React Native<br/>Works offline"]
        web["Web app<br/>React, keyboard-first<br/>For counter PCs"]
        links["Invoice links<br/>Pages for buyers<br/>No login needed"]
        admin["Admin console<br/>Catalog team<br/>Support tools"]
    end
    core["Laravel core: one app, separate modules<br/><br/>Phase 1: Businesses and users · Catalog · Items and stock · Sales · Purchases<br/>Parties and ledger · Payments and cash · Reports · Notifications · Sync<br/>Subscriptions · Outbox events<br/><br/>Added in Phase 2, on the same core: Marketplace · Orders, commission · Delivery · Credit"]
    subgraph data["Data and outside services"]
        pg["PostgreSQL<br/>Main database<br/>Row-level security"]
        redis["Redis<br/>Cache and job queues"]
        search["Search and files<br/>Typesense search<br/>S3 photos and PDFs"]
        outside["Outside services<br/>SMS, WhatsApp, AI<br/>Payments later"]
    end
    phone --> core
    web --> core
    links --> core
    admin --> core
    core --> pg
    core --> redis
    core --> search
    core --> outside
    classDef key fill:#e6f0fb,stroke:#2f6fd0,stroke-width:2px,color:#111
    class core key
```

The phone app keeps a local copy of the shop's data and syncs it with the core. Modules talk to each other through service interfaces and outbox events, so Phase 2 modules plug in without changing Phase 1 code.

**Stack decisions:**

| Decision | Choice | Why |
| --- | --- | --- |
| Backend | Laravel modular monolith: one deployable, each module in its own folder behind service interfaces | The team knows Laravel; one deployable is simple to run; a module can move out later if it needs to |
| Database | PostgreSQL | Row-level security as a second guard between shops; trigram and full-text search for catalog matching; strong transactions for money |
| Multi-tenancy | One database; every shop's rows carry its business ID, enforced by row-level security | The marketplace, linked ledgers and the shared catalog all need queries across businesses |
| Phone app | React Native with Expo, TypeScript | One codebase for Android and later iPhone, sharing code with the web app |
| Web app | React with Vite and TanStack Query, TypeScript | Fast, keyboard-friendly desktop screens |
| Shared code | One monorepo with shared packages: money maths, tax and totals, the typed API client, Bangla and English text, design tokens | Calculations and wording are written once |
| API | REST, versioned (/api/v1), described in OpenAPI, with typed clients generated from it | Old app versions keep working, and web and phone always match the server |
| Login | Phone number and one-time SMS code for owners; PINs for staff on shared devices; a token per registered device | Nothing to forget, fast staff switching, and lost devices can be logged out |
| IDs | UUIDv7, created on the device | Records made offline never collide, and they sort by time |
| Money | Whole poisha (1 taka = 100 poisha) stored as integers; quantities to 3 decimal places | No rounding errors in totals, dues or profit |
| Accounting | Double-entry ledger underneath; screens use khata words only | Every taka reconciles, reports can be trusted, and it's ready for credit later |
| Stock | Append-only stock movements with cached balances | Full history, easy checks, and balances can always be rebuilt |
| Background work | Redis queues with Laravel Horizon; a transactional outbox table for events | Notifications, reports and Phase 2 modules react to events without touching core code |
| Search | SQLite full-text search on the device for the shop's items; Typesense for the master catalog | Instant offline counter search and typo-tolerant catalog search |
| AI | A vision-language model API reads invoices; embeddings and rules match catalog items; people review low-confidence results | Quick to build, while people keep the catalog clean |
| Files | S3-compatible object storage | Bill photos, item photos and PDFs |
| Hosting | Managed cloud in the Singapore region with managed PostgreSQL, point-in-time recovery and daily off-site backups | Reliable without a large operations team; check whether Bangladesh rules require local hosting |
| Monitoring | Sentry for errors and crashes, uptime checks, structured logs, and PostHog or similar for product analytics | Problems are found before shops report them |

> **Note:** Part 3 refines the search row above: the phone starts with the shared in-memory search index, and switches to SQLite FTS5 only if the sprint 1 benchmark misses 100 ms at 50,000 items.

### Data model

Every record belongs to one business except the master catalog, which all shops share. Network links join two businesses' records once both are on the app.

*Every record belongs to one business; only the catalog is shared*

```mermaid
erDiagram
    MASTER_PART ||--o{ ITEM : "links to"
    ITEM ||--o{ DOCUMENT_LINE : "appears on"
    DOCUMENT ||--|{ DOCUMENT_LINE : "has"
    PARTY ||--o{ DOCUMENT : "is the other side of"
    BUSINESS |o--o{ PARTY : "is linked when on the app"
    ITEM ||--o{ STOCK_MOVEMENT : "moves stock"
    DOCUMENT ||--|{ LEDGER_ENTRY : "posts"
    ACCOUNT ||--o{ LEDGER_ENTRY : "holds"
    DOCUMENT ||--o{ NETWORK_LINK : "seller to buyer"
```

A document (sale, purchase, return or payment) has lines. Each line points to an item, and each item links to a master part. Every document posts balanced ledger entries, every line moves stock, and a party becomes a linked business once it joins.

**Rules:**

1. Every row that belongs to a shop carries its business ID. PostgreSQL row-level security enforces this on every query, using a session setting taken from the logged-in business.
2. Money is stored in whole poisha; nothing uses floating-point numbers.
3. Documents are never deleted. An edit creates a new version that reverses the old ledger and stock entries and posts new ones; a void keeps the record with its reason.
4. One document table covers every type: sale, sale return, purchase, purchase return, quotation, order, challan, payment in, payment out, expense, stock count and transfer. Phase 2 marketplace orders become one more type.
5. Each document's ledger entries balance (debits equal credits), and each item's stock equals the sum of its movements. A nightly job checks both for every shop and alerts the team.
6. Times are stored in UTC. The shop's business day runs on Bangladesh time, and reports use it.
7. Every party has a linked business field (empty until linked) and an origin field (how the relationship started) from day one.
8. One business must handle a big wholesaler's load: 50,000 items, 500 invoices a day and 10 years of history, without slowing down.

### Offline sync

The phone holds the shop's working data and syncs in the background, so the shopkeeper never waits for the network.

- **On the phone:** the shop's items, stock balances, parties and their balances, the last 12 months of documents (older ones load on demand), settings, and the master-catalog parts relevant to the shop.
- **Pull:** the app asks for everything that changed since its last sync point. The server returns the changed rows for each table and a new sync point.
- **Push:** the app sends its queued changes in order. The server checks permissions and totals, then saves each document in one transaction with its ledger and stock entries, and returns the result. A rejected change, which should be rare, comes back with a reason the user can act on.
- **No conflicts on money:** documents and payments are only ever added, never changed in place, so two devices cannot overwrite each other. For item or party details, the latest change wins field by field, and the activity log keeps both versions. If a device sells stock another device already sold, stock goes negative and the item goes on the fix list; the sale is never blocked.
- **Invoice numbers:** each device has its own series, so numbers never clash.
- **Same maths everywhere:** totals are calculated by the shared TypeScript package on phone and web, then recalculated by the server in PHP. One shared set of test cases runs against both, so the two can never drift apart.
- **When it syncs:** on opening the app, after every saved document, every few minutes while online, and on pull-to-refresh.
- **Always visible:** a small status shows whether everything is synced, how many changes are waiting, or a problem. It never blocks the screen.
- **First sync for big shops:** one compressed snapshot download instead of thousands of pages.
- **Security:** the local database is encrypted, and a device logged out remotely wipes its data the next time it connects.
- **Web app:** online first, with a queue that survives short outages. A fully offline web app comes in 1.3, only if suppliers' counters need it.
- **Technology:** WatermelonDB, or a similar SQLite sync layer, on the phone, with pull and push endpoints in Laravel.

### Search and Bangla

Shops judge the app on two things in the first minute: whether search finds the part, and whether the Bangla reads naturally.

**Search that finds the part:**

- Every name is also stored in a normalised form: lower case, no punctuation, Bangla and English digits unified, and spaces and dashes removed from part numbers, so "13101-KRM-840" matches "13101krm840".
- Every Bangla name also gets a Latin-script version, and every English name a Bangla one. With catalog aliases, "clutch", "ক্লাচ" and "klach" all find the same item.
- Typos are tolerated.
- Results are ranked: exact code or part number first, then items in stock, then items this shop sells often, then items that fit the chosen bike.
- A bike-model chip narrows any search to parts that fit that bike.
- Voice search in Bangla is tested in 1.3.

**Bangla that reads naturally:**

- Bangla is the default, with English one tap away. Every word lives in one shared text file, never in the code.
- The words come from a workshop with five shop owners before design starts: what they call due, deposit, party, goods, return and closing (for example বাকি, জমা, পার্টি, মাল, ফেরত).
- Each shop chooses Bangla or English digits. Amounts use lakh and crore grouping (1,00,000), and dates follow Bangladesh conventions.
- A clear open-source Bangla font (Noto Sans Bengali or Hind Siliguri) is built in. Text sizes are larger than standard and tested on 5-inch screens in daylight.
- A shop owner reviews new Bangla text before each release.

### Built for extensions

Phase 2 adds tables and modules; it never moves, re-keys or migrates Phase 1 data. Each later feature already has its foundation in Phase 1.

| Coming later | Phase 1 foundation it uses | What gets added |
| --- | --- | --- |
| Vendor marketplace and price comparison | Every item linked to a master part; price levels; business identities; published price lists | Vendor storefronts; comparison by price, delivery time, credit and returns; request for price |
| Ordering and commission | Order document type; linked businesses with their origin; outbox events | Order flow, commission rules by relationship origin, commission statements, settlement |
| Guaranteed payment | Double-entry ledger with room for platform accounts; payment records | bKash and Nagad gateway, holding payment until delivery, payouts to vendors |
| Sales rep app | Reserved rep role; device registration; activity log | Rep app, visit check-ins, rep incentives |
| Delivery | Shipment records on challans | Courier booking and tracking through courier APIs; grouped deliveries |
| Credit | Full payment history and dues ageing per party | Partner credit offers with limits based on history |
| Demand reports | Events and catalog links | Area reports for brands, only across 5 or more shops and never by name |
| Repair shop jobs | Service lines; party records | Job cards, vehicle history, service reminders |

**Rules for the team:**

- Every API stays backward compatible within its version, so older app versions keep working.
- New features ship behind per-business flags.
- No Phase 1 screen hard-codes something Phase 2 will change, such as who can be a document's counterparty.

### Security, privacy and data trust

Trust is a feature. Owners must believe their stock, prices and dues are safer in the app than in a paper khata.

- **Data promise (in Bangla, in the app and on paper at setup):** the shop owns its data. We never show a shop's items, prices, stock, parties or sales to another shop or to any outsider. Statistics are shared only across 5 or more shops, with no names, and we never contact a shop's customers to sell to them. The owner can export everything at any time and ask for deletion.
- **Access:** login by one-time SMS code. The owner is alerted to every new device login and can log devices out remotely; staff use PINs and role permissions.
- **Support access:** our team sees a shop's data only after the owner allows it in the app, for a limited time, and every view is logged.
- **Protection:** HTTPS everywhere; the database, backups and files encrypted at rest; an encrypted local database on phones; least-privilege access for our own team; secrets kept in a vault; security scans on every build.
- **Backups:** point-in-time recovery for the last 7–14 days, daily off-site copies kept for 30 days or more, and a test restore every month.
- **Invoice links:** long random addresses that cannot be guessed or listed, and the owner can switch any link off.
- **Legal:** terms of service and a privacy policy in Bangla and English. Before launch, check current Bangladesh data-protection rules, including whether data must be stored inside the country.

### Quality, performance and reliability

A billing app that is slow or wrong even once loses the shop's trust, so speed and correctness are tested like features.

| What | Target on a 2 GB Android phone |
| --- | --- |
| Opening the app | Under 3 seconds |
| Search results while typing | Under 100 milliseconds |
| Saving a bill | Under 300 milliseconds |
| Printing a receipt | Under 3 seconds |
| Syncing a normal day's changes | Under 10 seconds on mobile data |
| Opening an invoice link page | Under 2 seconds on mobile data |

- **Reliability targets:** the server is available 99.9% of each month; crash-free sessions reach 99.5% or more; no document is ever lost, because a bill saved offline is stored on the phone before anything else happens.
- **Money tests:** unit tests for every rule on totals, discounts, tax, rounding, costing and ledger posting, shared between the TypeScript and PHP code.
- **Random-sequence tests:** thousands of generated sales, returns, payments and edits must always leave the ledger balanced and stock equal to its movements.
- **Flow tests:** the eight key flows run automatically on every build, with Playwright on web and Maestro on Android.
- **Device lab:** five low-cost Android phones common in Jashore, three printer models and a barcode scanner; every release is tested on them.
- **Offline drill:** before each release, a full day of sales on two devices in airplane mode, then sync and check the numbers.
- **Releases:** every two weeks. Each goes first to staff phones, then two pilot shops, then 20% of shops, then everyone, through staged rollout on Google Play. New features sit behind per-shop flags, database changes stay backward compatible, and app versions up to three months old keep working.
- **When something breaks:** error alerts reach an on-call developer during shop hours, an in-app banner tells shops in Bangla what is happening, and every incident gets a written review.

### Build roadmap and team

Phase 1 ships in four releases over about 22 weeks. Each release starts only after the gate before it is checked with real shops.

*Four releases, each opened by a gate checked with real shops*

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 440}}}%%
flowchart TD
    r10["1.0 Foundations · weeks 1–4<br/>Monorepo, login, businesses and roles, the core data model, admin console<br/>Offline sync proven on a 2 GB Android phone, printing on the common printers<br/>Bangla vocabulary workshop, design system, catalog structure and first seeding"]
    g1{{"Gate: a bill made offline on a low-cost phone syncs to the web app with correct totals"}}
    r11["1.1 Counter pilot · weeks 5–10<br/>Items, catalog search, counter sale, party invoices, returns, held bills<br/>Parties, dues, payments, cash and expenses, invoice and statement links, reminders<br/>Printing and sharing, import tool, basic reports, pilot in 5–10 shops (2–3 of them suppliers)"]
    g2{{"Gate: 8 of 10 pilot shops bill every day for two weeks, with no lost data"}}
    r12["1.2 Wholesale and stock · weeks 11–16<br/>Price levels, quotations, challans and parcels, purchase by photo, landed cost<br/>Godowns, stock counts, barcodes, credit limits, dues ageing, daily closing<br/>Permissions and activity log, linked businesses, purchase inbox, matched ledger"]
    g3{{"Gate: 20 active shops, 5+ linked business pairs, 70% of sales billed in the app"}}
    r13["1.3 Retention and scale · weeks 17–22<br/>Automatic reminders, WhatsApp daily summary, reorder suggestions, approvals<br/>Cheques, serial and warranty, price lists, invite rewards, subscriptions<br/>Health scores, speed hardening, offline web app if suppliers need it"]
    g4{{"Phase 2 gate: 20–30+ active shops including 5+ big suppliers"}}
    p2["Phase 2 · vendor marketplace<br/>Built on the same data and code, with no migration"]
    r10 --> g1 --> r11 --> g2 --> r12 --> g3 --> r13 --> g4 --> p2
    classDef key fill:#e6f0fb,stroke:#2f6fd0,stroke-width:2px,color:#111
    classDef future fill:#f4f4f4,stroke:#888,stroke-dasharray:5 5,color:#444
    class g4 key
    class p2 future
```

Timings assume the team below. With a smaller team, stretch the weeks rather than skip a gate.

**Team:**

- One tech lead who owns delivery full-time and makes the daily technical calls.
- Two backend developers (Laravel, PostgreSQL).
- Two front-end developers: one for the React web app, one for the React Native phone app.
- One QA engineer from week 1, who owns the device lab and the offline drills.
- One product designer, part-time, who runs the vocabulary workshop and tests flows with shopkeepers.
- One or two catalog staff from week 1.
- One or two field onboarding agents from week 8, before the pilot.

**Working rhythm:** two-week sprints, a shop visit by the product lead every week, and a monthly meeting with the founding shops.

### Open questions to settle with shops

Answer these in the first four weeks, during 1.0; each one changes a detail of the plan above.

- Which billing apps do Jashore shops use now, what do they pay, and what do they complain about? This drives the feature checklist and the Business price.
- Which phones, printers and barcode scanners are most common at Jashore counters? This sets up the device lab.
- Which courier and parcel services do suppliers use for other districts, and do any offer booking or tracking APIs?
- How do wholesalers set prices: one wholesale price, or a different price for each party?
- Do any target shops need VAT invoices (Mushak 6.3) today?
- What words do shopkeepers use for due, deposit, party, goods, return and closing?
- Which hours and weekly holiday should support cover?
- Do big suppliers run more than one branch or godown, for example in Jashore and Dhaka?
- How much does a typical big supplier sell to other districts each month? This sizes the marketplace for Phase 2.

---

## Part 3: Engineering and design build plan

This plan turns the product plan into work: what the team builds in each phase and sprint, the tech stack, the system design, how search and screens stay fast on low-cost phones, and how the app should look and read for Bangladeshi shopkeepers.

### Phases at a glance

Three phases take about 38 weeks to a working marketplace, followed by ongoing growth. Product scope and retention for Phase 1 are in [Part 2](#part-2-phase-1-product-plan); the business case is in [Part 1](#part-1-business-analysis).

*Three phases: the shop app first, the marketplace on top, then credit and growth*

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 440}}}%%
flowchart TD
    p1["Phase 1 · shop app · weeks 1–22<br/>1.0 Foundations (weeks 1–4), 1.1 Counter pilot (5–10)<br/>1.2 Wholesale and stock (11–16), 1.3 Retention and scale (17–22)<br/>Billing, stock, dues, purchases, catalog, invoice links, linked ledgers"]
    g1{{"Gate: 20–30+ active shops, including 5+ big suppliers"}}
    p2["Phase 2 · vendor marketplace · weeks 23–38<br/>2.0 Storefronts and orders (23–28), 2.1 Payments and trust (29–34)<br/>2.2 Delivery and growth (35–38)<br/>Commission only on marketplace orders, set by how each relationship started"]
    g2{{"Gate: 10+ vendors with steady repeat orders and commission paid on time"}}
    p3["Phase 3 · credit, insights, new segments · from week 39<br/>Partner credit, demand reports, repair-shop job cards, iPhone app, new districts"]
    p1 --> g1 --> p2 --> g2 --> p3
    classDef key fill:#e6f0fb,stroke:#2f6fd0,stroke-width:2px,color:#111
    classDef future fill:#f4f4f4,stroke:#888,stroke-dasharray:5 5,color:#444
    class p1 key
    class p3 future
```

Each phase starts only when the gate before it is met, whatever the calendar says. The weeks assume the team in Part 2, plus one backend developer for payments from week 23.

### Phase 1 sprint plan

Phase 1 runs as 11 two-week sprints. Each sprint ends with a demo to two shopkeepers, and it is done only when its last column is true.

| Sprint | Build | Design, catalog and operations | Done when |
| --- | --- | --- | --- |
| 1 (weeks 1–2) | Monorepo, CI and staging; OTP login, devices, businesses and roles; core schema; spikes on sync, search at 50,000 items, and Bangla printing | Vocabulary workshop with 5 owners; wireframes of the 8 key flows; catalog structure and the first 5 bike models | Each spike is decided with measured numbers; wireframes tested with 3 shopkeepers |
| 2 (weeks 3–4) | Sync v1: pull, push, change counters, idempotent writes; items, units and prices; parties; a minimal sale document; shared design components on phone and web; Filament admin console | Visual design v1; catalog to 10 bike models | Gate 1.0: a bill made offline on the 2 GB phone syncs to the web app with correct totals |
| 3 (weeks 5–6) | Sales with ledger posting and stock movements; shared money package with PHP parity tests; counter sale screen; local search v1; thermal printing; sharing as image or PDF | Usability test of the counter sale; memo templates | A 3-item sale takes under 20 seconds in tests on the 2 GB phone |
| 4 (weeks 7–8) | Party invoice on web (keyboard-first); returns; held bills; payments with allocation; cash and expenses; party ledger and statements; invoice and statement link pages; manual reminders; Excel import; basic reports; owner home | Onboarding kit: cheat sheet and 6 short Bangla videos; catalog to 15–20 bike models | Feature-complete for the pilot; a full-day offline drill passes |
| 5 (weeks 9–10) | Weekly fix releases; speed and crash work against the budgets | Set up 5–10 pilot shops, 2–3 of them suppliers; daily check-ins | Gate 1.1: 8 of 10 pilot shops bill every day for two weeks, with no lost data |
| 6 (weeks 11–12) | Price levels and last price; quotations; challans and shipments; purchase returns and landed cost; godowns and transfers | Pilot feedback round; designs for 1.2 | Supplier pilot shops send challans and record parcels in the app |
| 7 (weeks 13–14) | Purchase by photo; stock counts; barcode scanning and labels; credit limits; dues ageing; collection list; daily closing | Catalog review queue live; grow to 15 shops | A 20-line printed supplier bill is entered from a photo in about a minute |
| 8 (weeks 15–16) | Detailed permissions; activity log and risk alerts; linked businesses, purchase inbox and matched ledger; full reports | Grow to 20+ shops | Gate 1.2: 20 active shops, 5+ linked pairs, 70% of sales billed in the app |
| 9 (weeks 17–18) | Automatic reminders with quiet hours; WhatsApp daily summary; reorder suggestions; discount approvals; cheques | Bangla message templates reviewed by owners | Reminders go out on schedule, never at night or on holidays |
| 10 (weeks 19–20) | Serial numbers and warranty; price lists; invite rewards; subscriptions and plan limits; shop health dashboard | Founding-shop programme; price test for the Business plan | Shops can upgrade and pay; the health score flags quiet shops |
| 11 (weeks 21–22) | Speed hardening; offline web app if suppliers need it; security review; scale-up checklist; Phase 2 design spikes | Retention review of every shop | Gate to Phase 2: 20–30+ active shops, including 5+ big suppliers |

### Phase 2 plan: vendor marketplace

Phase 2 turns the trade already flowing through the app into ordering, with commission only on marketplace orders. It runs about 16 weeks in three releases.

| Release | Weeks | Build | Done when |
| --- | --- | --- | --- |
| 2.0 Storefronts and orders | 23–28 | Vendor profiles and storefronts from published items; comparison by master part (price, stock, delivery time, credit, returns); request for price; order documents end to end (order → vendor accepts → challan and invoice → buyer's purchase inbox); a commission engine that uses each relationship's origin; monthly commission statements | 10 vendors listed; the first 50 marketplace orders delivered; statements match the orders |
| 2.1 Payments and trust | 29–34 | bKash and Nagad payments through a licensed payment partner, held until the buyer confirms delivery; vendor payouts; disputes and returns; ratings; a rep app that places orders for shops | Payments settle with no manual work; disputes are resolved within 3 days |
| 2.2 Delivery and growth | 35–38 | Courier booking and tracking through courier APIs; grouped deliveries; leakage checks from stock-in data; vendor ranking; featured placement | Repeat orders and commission meet the targets set at 2.0 |

**Engineering notes:**

- Orders are one more document type, so they reuse lines, ledger posting, stock and sync.
- Commission posts to platform accounts in the same double-entry ledger, so every taka of commission traces back to an order.
- Holding buyers' money may need a licence. Use a licensed payment partner's split or escrow features rather than the company's own account, and confirm this with a lawyer before 2.1.
- A security review and an outside penetration test happen before payments go live.
- Phase 2 adds one backend developer for payments and settlement from week 23.

### Phase 3 plan: credit, insights and new segments

Phase 3 is a set of separate tracks. Each starts when what it depends on is ready, not on a fixed date.

| Track | What gets built | Starts when |
| --- | --- | --- |
| Credit | Partner credit offers inside ordering; limits based on payment history; repayments through the ledger | There are 6+ months of marketplace payment history and a signed lending partner |
| Demand insights | Area reports for brands and distributors, only across 5+ shops and never by shop name | Catalog coverage is high and each reported area has enough shops |
| Repair shops | Job cards, vehicle history, service reminders | Repair shops are a meaningful share of users |
| New segments | Easybike, truck and bus catalogs with their own search chips | The catalog team has capacity |
| New districts | Recruiting shops district by district, following suppliers' customer lists | Support and field teams can cover the district |
| iPhone app | A release from the same React Native code | Android is stable and iPhone users ask for it |

### Tech stack

Every choice builds on what the team already knows (Laravel and React), runs well on low-cost Android phones, and avoids depending on a single vendor. Use the current stable release of each tool at the start of Phase 1.

**Backend and data:**

| Layer | Choice | Why |
| --- | --- | --- |
| Framework | Laravel, as a modular monolith with one module folder per area | The team knows it, and one deployable is simple to run |
| Database | PostgreSQL with row-level security, pg\_trgm (fuzzy text) and pgvector (embeddings) | Safe money transactions, tenant isolation, and catalog matching in the same database |
| Cache and queues | Redis with Laravel Horizon | Background jobs with retries and a dashboard |
| Real-time | Laravel Reverb (websockets), plus Firebase Cloud Messaging for push | Live updates between a shop's devices, and notifications when the app is closed |
| Catalog search | Typesense, through Laravel Scout | Typo-tolerant search with synonyms and filters for bike, brand and part type |
| Files | S3-compatible object storage, with uploads going directly from the apps | Bill photos, item photos and PDFs |
| PDFs | Gotenberg (headless Chromium) | Renders Bangla conjuncts correctly, which many PHP PDF libraries do not |
| Admin console | Filament | Internal tools (catalog review, shops, support) in days instead of weeks |
| Feature flags | Laravel Pennant | Turns features on per shop or per group |
| Roles | spatie/laravel-permission with teams, one team per business | Tried-and-tested role and permission handling |
| API docs | Scramble (OpenAPI generated from the code) | The typed clients for phone and web are generated from it |

**Phone and web apps:**

| Layer | Choice | Why |
| --- | --- | --- |
| Phone framework | Expo (React Native) with the New Architecture and Hermes, in TypeScript | One codebase for Android and later iPhone, with fast startup |
| Navigation | Expo Router | File-based screens that load lazily |
| Local database and sync | WatermelonDB with Laravel pull and push endpoints; PowerSync is the fallback, decided in sprint 1 | Offline-first data with screens that update themselves |
| Small fast storage | react-native-mmkv, with tokens in expo-secure-store | Settings and session data without waiting |
| Lists | FlashList | Smooth scrolling through long item and memo lists on cheap phones |
| Forms and validation | react-hook-form with zod, shared with web | One set of validation rules |
| Styling | NativeWind on phone and Tailwind CSS on web, from one set of design tokens | The same colours, sizes and spacing everywhere |
| Icons | Lucide (React and React Native) | One consistent icon set |
| Camera and barcodes | react-native-vision-camera with its code scanner | Fast barcode scanning and bill photos |
| Bluetooth printing | A Bluetooth Classic (SPP) module, with BLE where a printer supports it | Most low-cost thermal printers use Bluetooth Classic |
| Web framework | React with Vite and TypeScript, TanStack Router and TanStack Query | Fast builds, typed routes and cached server data |
| Big tables | TanStack Table with TanStack Virtual | Thousands of rows without slowing down |
| UI components | Radix primitives, through shadcn/ui, on web | Accessible, keyboard-friendly building blocks |
| Web offline | Workbox service worker, with Dexie (IndexedDB) for cached data and the outbox | Survives refreshes and short outages |
| Text and formats | i18next for text; the shared package for numbers, money and dates | Bangla and English from one source |

**Services and tools:**

| Need | Choice | Notes |
| --- | --- | --- |
| SMS | A Bangladeshi SMS gateway with a masked sender name, plus a second one as backup | Choose by delivery rate across all operators in the sprint 1 test |
| WhatsApp | The phone's share menu in 1.1; WhatsApp Business Platform (Cloud API) for automatic messages in 1.3 | Share-menu messages are free and come from the shop's own number |
| AI | A vision-language model API for bill photos and an embedding model for catalog matching | Kept behind one interface, so the provider can be swapped |
| Errors and crashes | Sentry on the API, phone and web | Every error in one place |
| Product analytics | PostHog, self-hosted or cloud | Funnels and retention per shop |
| Internal dashboards | Metabase on a read replica | Shop health and business numbers without touching production |
| Uptime | An external uptime monitor with SMS alerts | Outages are known within a minute |
| Code and CI | GitHub with GitHub Actions; EAS Build and EAS Update for the phone app | Automated tests, builds and staged releases |

### Code layout

One repository holds the API, both apps and the shared packages, so a change to money maths or wording lands everywhere in one pull request.

```text
apps/
  api/          Laravel: app/Modules/<Module>/ (routes, models, services, events, tests), Filament admin
  mobile/       Expo app: app/ (screens), features/<feature>/, db/ (WatermelonDB models), print/
  web/          React + Vite: routes/, features/<feature>/, workers/ (search index)
packages/
  domain/       money in poisha, tax, totals, rounding, ledger posting rules, amounts in Bangla words
  search/       normalisation, transliteration, phonetic keys, index, ranking
  api-client/   types and client generated from the OpenAPI file
  i18n/         Bangla and English text; number, money and date formatters
  ui-tokens/    colours, type scale, spacing, corners (Tailwind and NativeWind config)
  fixtures/     shared test cases (JSON) run by both the TypeScript and PHP tests
```

**Module rules:**

- Each Laravel module owns its tables. Other modules call its service interface or listen to its events, and never query its tables directly.
- Reports are the one exception: they read from read models built for reporting.
- The PHP side has its own copy of the money and search rules. The shared fixtures in `packages/fixtures` keep both copies giving the same answers.

### System design

A bill is saved on the device first and printed straight away. The server then makes it final in one database transaction, and an outbox tells every other part of the system.

*A bill is saved on the phone first; the server makes it final and tells everyone*

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 440}}}%%
flowchart TD
    app["Phone or web app<br/>Saves the bill locally in under 300 ms<br/>Prints and shares it at once"]
    push["Sync push<br/>Changes sent in order, gzip-compressed<br/>Same IDs on retry, so nothing doubles"]
    tx["One database transaction<br/>Document and lines, ledger entries, stock movements<br/>Party and stock balances<br/>Change counter, locked first<br/>Outbox event"]
    relay["Outbox relay<br/>Publishes each event to the queue only after the commit"]
    c1["Search index<br/>Items and catalog matching"]
    c2["Notifications<br/>SMS, WhatsApp, push"]
    c3["Report totals<br/>Daily totals per shop"]
    c4["Buyer's inbox<br/>Linked shops get the purchase"]
    c5["Other devices<br/>Told to pull over websocket"]
    app -->|"when online"| push
    push -->|"validated, totals rechecked"| tx
    tx -->|"after commit"| relay
    relay --> c1 & c2 & c3 & c4 & c5
    classDef key fill:#e6f0fb,stroke:#2f6fd0,stroke-width:2px,color:#111
    class tx key
```

Every consumer is idempotent: if an event arrives twice, nothing happens twice.

**Backend rules:**

1. **Tenant context:** a middleware checks the user's membership of the business named in the request. It then sets that business for row-level security with `set_config('app.business_id', …, true)` inside each transaction, a transaction-local setting that stays correct behind a connection pooler such as PgBouncer.
2. **Two guards:** Laravel global scopes add the business ID to every query, and row-level security blocks any query that slips past them. CI tests every endpoint with two businesses to prove neither can see the other's data.
3. **Write transaction:** a document, its lines, ledger entries, stock movements, cached balances, the business's change counter and an outbox event are written together or not at all.
4. **Lock order:** the business's change counter first, then items in ID order, then parties. The fixed order prevents deadlocks. Because the counter is locked first, a business's writes commit in counter order, which keeps sync exact.
5. **Idempotency:** every write carries UUIDs made on the device. A repeated push returns the stored result instead of writing again.
6. **Cached balances:** item stock per location and party balances are updated inside the write transaction. A nightly job recomputes them from the entries and alerts on any difference.
7. **Events:** once a transaction commits, the outbox relay publishes its event to the Redis queues. Consumers update the search index, send notifications, update report totals, fill linked buyers' inboxes and poke other devices.
8. **Real-time:** after a commit, the shop's other devices get a websocket message through Reverb, or a push message if the app is closed, telling them to pull.
9. **Reports:** events keep daily totals per shop, item and party up to date. Heavy reports and exports run as queued jobs on a read replica and arrive as files.
10. **Scheduled jobs:** integrity checks (nightly), reminders (every 15 minutes, respecting quiet hours), daily summaries (at each shop's closing time), backup checks and subscription renewals.

### Database schema

These are the main Phase 1 tables. Every shop-owned table also has `id` (UUIDv7), `business_id`, `version` (the change counter at its last change), timestamps, and `deleted_at` as a tombstone for sync. The shared catalog tables have no business ID.

| Table | Key columns | Notes |
| --- | --- | --- |
| businesses | name, kind (retail, wholesale, repair), phone, district, settings, plan | One row per shop: the tenant |
| users, memberships | phone; business\_id, user\_id, role, pin\_hash | One person can belong to several businesses |
| devices | user\_id, series\_prefix, push\_token, last\_seen\_at, revoked\_at | Each device's invoice series; remote log-out |
| locations | name, kind (shop, godown) | Stock is kept per location |
| items | master\_part\_id, name\_bn, name\_en, code, part\_numbers, unit, cost, low\_stock, rack, search\_key, phonetic\_key | Search keys are recomputed on every write |
| item\_prices | item\_id, level, price | Retail, repair shop, wholesale, special |
| parties | name, phone\_e164, district, kind, price\_level, credit\_limit, linked\_business\_id, origin | Customers and suppliers in one table |
| documents | type, series, number, party\_id, location\_id, doc\_date, subtotal, discount, tax, total, paid, status, revision | Every document type in one table; money in poisha |
| document\_lines | document\_id, item\_id, qty, unit, rate, discount, amount, unit\_cost | Unit cost is fixed at the moment of sale |
| ledger\_entries | document\_id, account\_id, party\_id, debit, credit, posted\_at | Append-only; each document balances |
| accounts | kind (cash, bank, bKash, Nagad, receivable, payable, sales, cost of goods, stock, expense), name | A small chart of accounts created for every shop |
| stock\_movements | item\_id, location\_id, qty, unit\_cost, document\_line\_id, moved\_at | Append-only |
| item\_stock, party\_balances | Cached quantity and value; cached balance | Updated in the write transaction; checked nightly |
| shipments | document\_id, carrier, booking\_no, packages, freight, freight\_paid\_by, status | Parcels on challans |
| business\_links, document\_links, item\_mappings | Pairs of rows across two businesses | The network: linked parties, invoice to purchase, item to item |
| master\_parts, vehicles, fitments, part\_aliases, brands, part\_types | The shared catalog | No business ID; edited only by the catalog team |
| audit\_logs | actor, device, action, entity, before, after | Who changed what, and when |
| outbox\_events | type, payload, published\_at | Written in the same transaction as the change |
| sync\_counters | business\_id, counter | Locked and incremented by every write transaction |

**Indexes:** every shop table's indexes start with `business_id`, for example `(business_id, version)` for sync pulls and `(business_id, party_id, doc_date)` for ledgers. Trigram indexes cover catalog names and aliases. When the largest tables (stock movements, ledger entries, document lines) pass about 100 million rows, they move to hash partitioning by business ID.

### API and sync protocol

The API is plain REST, and the apps get almost all their data through two sync endpoints.

**API conventions:**

- JSON under `/api/v1`, with resource names (`/documents`, `/parties`) and actions as sub-resources (`POST /documents/{id}/void`).
- Each request names the business in a header (`X-Business-Id`), which is checked against the user's membership.
- Money travels as whole poisha in integers. Quantities travel as strings with 3 decimals, so JSON never rounds a value.
- Lists use cursor pagination, which stays correct while new data arrives.
- Errors return a code, the field and parameters, never a sentence. The apps turn each code into Bangla or English text.
- The OpenAPI file is generated on every build, and any change that would break older apps fails CI.
- Rate limits apply per device and per business. One-time codes are also limited per phone number and per IP address, because SMS fraud costs real money.

**Sync protocol:**

1. **Pull:** `GET /sync/pull?cursor=<n>` returns every row in the business with `version` greater than the cursor, grouped by table, including tombstones for deletions, plus the new cursor. Large results come in pages of about 2,000 rows.
2. **Push:** `POST /sync/push` sends up to 500 queued changes in the order they were made. Each document is applied in its own transaction. The response marks each change as applied, already applied, or rejected with a code.
3. **Order:** the app pushes first, then pulls, so the user always sees the server's final version of their own changes.
4. **First sync:** a new device downloads a compressed snapshot of the business, then continues with normal pulls from the snapshot's cursor.
5. **Compression:** gzip both ways. A normal day's sync for a busy supplier stays well under 1 MB.
6. **App upgrades:** each pull carries the app's schema version. The server leaves out fields an old app doesn't know, and the app migrates its local database before syncing.
7. **Retries:** failed pushes retry with growing waits, from 5 seconds up to 5 minutes, while the device is online. The user sees how many changes are waiting, never an error pop-up.

### Search design

Search must feel instant and find the part however it is typed: Bangla, English, Banglish, part number or bike model. The shop's own items are searched on the device, and the master catalog on the server.

| What is searched | Where | How | Target |
| --- | --- | --- | --- |
| The shop's items and parties | On the device (phone and web) | The shared search package: precomputed keys held in memory, run in a Web Worker on web | Under 100 ms for 50,000 items on the 2 GB phone |
| Old memos | On the device for the last 12 months; on the server for older ones | By number, party, amount or date | Under 200 ms on the device |
| The master catalog | Server | Typesense, with aliases as synonyms and filters for bike, brand and part type | Under 300 ms online |
| Catalog matching (admin and AI) | Server | Candidates from pg\_trgm and pgvector, then rules and AI ranking | Runs in the background |

If the in-memory index misses the 100 ms target on the test phone in sprint 1, the phone switches to SQLite FTS5 with a trigram tokenizer. The ranking step stays the same either way.

**Normalisation (identical in TypeScript and PHP, checked by the shared fixtures):**

1. Unicode NFC, with Bangla letters that have two encodings (such as য়, ড় and ৎ) mapped to one form, and zero-width joiners removed.
2. Lower case, punctuation removed, and Bangla digits turned into 0–9.
3. A code key for part numbers and shop codes, with spaces, dashes and dots removed, so "13101-KRM-840" matches "13101krm840".
4. Word keys from the item's names, aliases and brand, and the bikes it fits.
5. A phonetic key that reduces both scripts to the same consonant skeleton, so "clutch", "ক্লাচ" and "klach" match each other.

**Ranking (one shared function):** exact code matches come first. After that, results are ordered by matches at the start of a word, the share of query words found, phonetic matches, being in stock, how often the shop sells the item, fit with the chosen bike, and recent sales to the current party. The weights are tuned from search logs.

**Learning from use:** when a salesman searches a word and then picks an item, the word becomes an alias for that item in that shop. Words that repeat across shops are offered to the catalog team as master aliases.

**Search screen behaviour:**

- The search box is focused when the sale screen opens, and results update with every key press.
- Each result shows the shop's name for the item, part number, brand and quality, stock (red at zero, amber when low), the price for the current party, and the rack.
- With an empty search box, the screen shows recent and best-selling items as large tiles.
- A scan button sits inside the search box. On web, a fast burst of keys ending in Enter is treated as a barcode scan.
- Bike chips, with recently used bikes first, narrow the results to parts that fit.
- With no result, the first action is "Quick add '\<what was typed>'", then "Search the master catalog".
- On web, arrow keys move through results, and Enter picks one and jumps to the quantity.

### Rendering and speed

Screens draw from local data first, so the app feels instant even on a slow network; the network only updates what is already on screen. The speed targets are in Part 2's quality section.

**Phone (React Native):**

- Hermes and the New Architecture are on, and screens load lazily. The home screen shows cached figures within a second of opening, and sync starts after the first paint.
- Long lists use FlashList with fixed row heights and memoised rows, so only about one screen of rows is ever drawn.
- Each screen subscribes only to the records it shows. Totals are calculated by pure functions from the shared package and memoised.
- Animations last 150–200 ms and run on the UI thread with Reanimated. They switch off when the phone's reduce-motion setting is on.
- List rows have no shadows, blurs or gradients: they are slow on low-cost graphics chips and hard to read in sunlight.
- Lists show no photos by default. Thumbnails are 200 px WebP, cached on the device.
- Background sync waits for a pause in typing before doing heavy work.
- Each release is profiled on the 2 GB phone and must scroll the item list at close to 60 frames a second.

**Web (React):**

- Routes are code-split, and the sale screen is preloaded. The first load of the app shell stays under 250 KB of compressed JavaScript.
- Big tables use TanStack Virtual, so 10,000 rows scroll like 50.
- The search index is built and queried in a Web Worker, so typing never stutters.
- Every save is optimistic: it goes into the local cache and shows at once, then syncs. Failures appear in the sync status, not as pop-ups.
- Skeleton placeholders appear only for server-only data such as long reports.
- Unsaved forms are kept as drafts in IndexedDB, so a power cut or a refresh loses nothing.

**Invoice link pages:**

- Server-rendered HTML with a few kilobytes of CSS and almost no JavaScript, so they open in under 2 seconds on mobile data.
- They use the phone's own Bangla font first (Android and iPhone both include one) and download a small font file only if needed.
- The pages are private: they are marked noindex and never listed anywhere.

### Printing, PDFs and Bangla text

Bangla is a complex script: letters join into conjuncts (ক্ষ, জ্ঞ, ন্ত্র) and vowel signs sit around them. Many tools draw it wrongly, so every output uses an engine that shapes Bangla properly.

| Output | How it is made | Why |
| --- | --- | --- |
| Thermal receipt (phone) | The memo is drawn as an off-screen view and captured as an image 384 or 576 dots wide. It is turned into black and white and sent to the printer as ESC/POS raster graphics over Bluetooth | The phone's own text engine shapes Bangla correctly, and most cheap printers have no Bangla font |
| Thermal receipt (web) | Browser printing, with page sizes set for 58 mm and 80 mm | Chrome shapes Bangla correctly |
| A4 and A5 memos, challans and statements (web) | Browser printing with dedicated print styles | Exact layout with the shop's logo |
| PDFs (shared links, statements, exports) | HTML templates rendered on the server by Gotenberg (Chromium), cached per document version | Correct conjuncts, from the same templates as the screens |
| Excel exports | Generated on the server, with numbers stored as numbers, not text | Accountants can calculate with them |

**Bangla test set:** every release renders a fixed list of hard words on screen, on receipts and in PDFs, and compares them with approved images. The list includes ক্ষ, জ্ঞ, ন্ত্র, র‍্যাক (which needs a zero-width joiner), common English loanwords written in Bangla, and long shop names.

### Design rules for Bangladeshi shopkeepers

The app should feel as familiar as bKash and a paper khata from the first minute. These rules sit on top of the product principles in Part 2.

1. **Use patterns people already know.** Use the দিলাম / পেলাম (gave / got) buttons that digital khata apps made familiar, PIN entry like the mobile-wallet apps, and tap-and-hold to confirm money actions that can't be undone, such as voiding a memo.
2. **Words over icons.** Every icon has a text label. Icons help people scan, but the words carry the meaning.
3. **One main action per screen.** A full-width button at the bottom, in the thumb's reach, and never two equally loud buttons.
4. **Money is always big and clear.** Amounts are the largest text on any screen: green for money in, red for money out or due. A + or − sign always goes with the colour, so colour is never the only signal.
5. **Show that it worked.** A clear saved tick, a short sound if the shop wants one, and the sync status always in view. People trust what they can see.
6. **Forgive mistakes.** Undo for 10 seconds after most actions instead of "Are you sure?" pop-ups; voids and edits keep their history.
7. **Ask for little, remember a lot.** Defaults come from the shop's own habits: last price, last payment method, last party.
8. **Readable in a busy shop.** A light theme by default, with strong contrast for daylight and tube lights; a dark theme as an option.
9. **Built for older eyes and big thumbs.** Text follows the phone's font-size setting up to 130% without breaking layouts, and touch targets are at least 48 dp.
10. **Test with shopkeepers every sprint.** Five shopkeepers per round, in their own shops at quiet hours, doing timed tasks while thinking aloud in Bangla. Record task success, time taken, mistakes and every word they misread.

### Words, numbers and dates

The app speaks the language of the market, not of accounting software. Every word below is a starting point, to be confirmed in the vocabulary workshop.

| Concept | Starting word | Notes |
| --- | --- | --- |
| Sale bill | মেমো (ক্যাশ মেমো) | What shops already call a bill; test ইনভয়েস with suppliers |
| Delivery note, supplier's bill | চালান | Common for goods sent and goods received |
| Ledger | খাতা | Familiar from paper and from khata apps |
| Amount a customer owes | বাকি | The everyday word for credit sales |
| Money received | জমা, আদায় | জমা for payments in; আদায় for collections |
| Receivable and payable totals | পাবো, দেবো | Simpler than পাওনা and দেনা on buttons; test both |
| Gave and got | দিলাম, পেলাম | Button labels for money out and money in |
| Party | পার্টি | The trade word for regular customers and suppliers |
| Supplier, wholesaler | মহাজন or সাপ্লায়ার | Older traders say মহাজন; test which reads better |
| Goods, stock | মাল, স্টক | মাল on everyday screens, স্টক in counts and reports |
| Return | ফেরত |  |
| Discount | ছাড় | Suppliers may call trade discounts কমিশন, so don't use that word for anything else in the app |
| Profit | লাভ |  |
| Purchase, sale | কেনা, বিক্রি | Everyday words read faster than ক্রয় and বিক্রয় |
| Cash | নগদ |  |
| Closing the day | ক্যাশ মেলানো | "Matching the cash" |
| Balance carried forward | জের | Traditional khata word; check that younger staff know it |

**Tone:** polite আপনি everywhere, short sentences, and no English jargon such as "sync" or "debit" on shop screens.

**Numbers and money:**

- Each shop chooses Bangla (১২৩) or English (123) digits at setup; the workshop decides the default. Every field accepts both when typing.
- Part numbers, codes and phone numbers always show exactly as typed, whatever the digit setting.
- Amounts use lakh and crore grouping (১২,৫০,০০০) with the ৳ sign before the number. Whole taka is the default; poisha shows only if the shop turns it on.
- A4 and A5 memos also show the total in words, such as "কথায়: বারো হাজার পাঁচশত টাকা মাত্র". A shared function produces these words, with lakh and crore support.

**Dates and times:**

- Dates show as DD/MM/YYYY, with Bangla or English month names, and quick choices for আজ (today) and গতকাল (yesterday).
- In Bangla, times use the 12-hour clock with সকাল, দুপুর, বিকাল, সন্ধ্যা and রাত.
- The Bangla calendar date can appear beside the English date on memos if the shop wants it.

**Phone numbers:** accept 01XXXXXXXXX, +8801XXXXXXXXX, 8801XXXXXXXXX and Bangla digits, and store them as +8801XXXXXXXXX. Check the 11-digit length and the operator prefix (013–019).

### Visual design system

A calm, high-contrast look that reads well in a busy shop and stays clearly different from the payment apps shops also use.

| Element | Decision |
| --- | --- |
| Fonts | One family with both Bangla and Latin letters, chosen in sprint 1 after testing Noto Sans Bengali (with Noto Sans) against Hind Siliguri side by side. No italics: Bangla italics look broken, so emphasis uses weight and colour |
| Text sizes (phone) | Body 16 sp, labels 14 sp, amounts 20–28 sp bold, screen titles 20 sp; nothing under 12 sp |
| Line height | 1.5 times the font size for Bangla, because vowel signs sit above and below the letters |
| Numbers | Right-aligned in tables, with equal-width (tabular) digits where the font has them |
| Brand colour | A deep teal or indigo: different from the pink and orange of the big mobile-wallet apps, and never red or green |
| Meaning colours | Green: money in, in stock. Red: due, money out, out of stock. Amber: low stock, warnings. Always paired with a sign, icon or word |
| Contrast | At least 4.5:1 for all text, checked on a real phone outdoors |
| Spacing | An 8-point grid: comfortable spacing on phone, compact on web tables |
| Touch targets | At least 48 dp; main buttons 56 dp tall and full width |
| Corners and depth | 8 dp corners; flat surfaces with borders instead of shadows |
| Icons | Lucide, 24 dp, always with a label |
| Motion | 150–200 ms, used only to show where something went; off when reduce-motion is on |
| Components | Built once in the token-based kit: buttons, inputs, number pad, money display, list rows, party and item cards, bottom sheets, sync status, empty states |

### Screens, navigation and input

The phone app is built for one hand at the counter; the web app is built for a keyboard at a desk.

**Phone navigation:** five bottom tabs, each with an icon and a word: হোম, বিক্রি, মাল, খাতা and আরও.

- **হোম (home):** today's sales, cash in hand and collections at the top. Below them come four large action tiles (নতুন মেমো, মাল কেনা, টাকা পেলাম, টাকা দিলাম), today's collection list, and alerts for low stock and the fix list.
- **বিক্রি (sales):** memos and returns, newest first, with filters for unpaid memos and by party.
- **মাল (stock):** items with stock and price, counts, transfers and purchases.
- **খাতা (khata):** parties with their balances, পাবো and দেবো totals at the top, and reminders.
- **আরও (more):** reports, cash and expenses, staff, settings and help.

**Web layout:** a left sidebar with the same sections, and a top bar with global search (Ctrl+K). The top bar also has buttons for a new memo, a new purchase and receiving a payment, each showing its shortcut. The voucher shortcuts match Tally's (F5 payment, F6 receipt, F8 sale, F9 purchase), which many accountants in Bangladesh already know.

**Typing and input:**

- Most people type Bangla phonetically in Latin letters (Banglish). Names are stored exactly as typed in either script, and search handles both.
- The sale screen has a large built-in number pad with 00, + and ×. Quantity and price fields accept sums such as "12×350" and show the result.
- Amount fields open the number pad directly, so there is no switching between keyboards.
- Barcodes scan with the camera on phone, and with USB or Bluetooth scanners on web and Android.
- Choosing a party searches by name, phone digits or district. "Add new party" needs just a name and a phone number.
- Every form saves a draft as it is filled in, so a phone call or a crash never loses a half-made memo.
- Voice search in Bangla is tested in 1.3, using the phone's own speech recognition.

### The memo

The memo is what the shop's customers see, so it must look like a proper Bangladeshi cash memo and carry the shop's name with pride.

**Receipt (58 mm and 80 mm):** the shop name in large type, then address and phone; memo number, date and time; each line as name, quantity × rate = amount; total, paid and due. Party sales also show the previous due and the total due. A QR code opens the memo link, and a short footer line closes it.

**A4 and A5 memo:** shop logo, name, address and phone, plus trade licence and BIN if the shop has them. The title reads "ক্যাশ মেমো" or "চালান", followed by the party's name, address and phone. The table has ক্রমিক, বিবরণ, পরিমাণ, দর and টাকা columns (serial, description, quantity, rate, amount). Below it come the totals with the amount in words, the previous due and total due, the shop's own terms (for example "বিক্রিত মাল ফেরত নেওয়া হয় না", sold goods are not taken back), and signature lines for buyer and seller.

**Rules:**

- Every template is tested with long Bangla names, 100-line memos and amounts in crore.
- Shops choose the memo's language separately from the app's, because some suppliers send English memos to other districts.
- A small line with the app's name sits at the bottom of every memo and memo link, so each memo markets the app to the shop's customers. The Business plan can remove it.

### Messages and local customs

Messages go out in the shop's name, so they must sound like the shop and respect local habits.

- **SMS cost:** an SMS in Bangla letters fits 70 characters per part, against 160 in English letters, so Bangla reminders cost about twice as much. Keep templates short, and put the details behind the statement link.
- **WhatsApp first:** in 1.1, reminders and memos go through the shop's own WhatsApp from the share menu: free, personal and trusted. Automatic WhatsApp messages need approved templates and arrive in 1.3.
- **Greetings:** templates start with a neutral greeting, and each shop can edit the greeting and sign-off to match how it talks to its customers.
- **Quiet hours:** no automatic messages between 9 pm and 9 am, on the shop's weekly holiday, or on Eid and other public holidays. Each shop can change these.
- **Ramadan:** shops trade late into the evening, so daily summaries follow each shop's closing time, and support hours shift to match.
- **Halkhata:** before Pohela Boishakh, or whatever date a shop holds it, a Halkhata mode prepares invitation messages showing each party's due. It tracks collections during the event and carries balances into the new year's khata, turning the tradition into a collection drive.
- **Eid seasons:** demand peaks before Eid, so once a shop has a year of history, reorder suggestions use last year's season.

### Technical spikes and risks

Sprint 1 settles the riskiest choices with measurements on real devices, not opinions.

| Risk | Spike in sprint 1 | Decision rule |
| --- | --- | --- |
| Sync engine | Build pull and push with WatermelonDB; try PowerSync on the same data | Choose the one that loads 50,000 items in under 60 seconds and saves a bill in under 300 ms on the 2 GB phone, with less custom code |
| Item search at 50,000 items | Benchmark the shared in-memory index on the 2 GB phone | If the 95th-percentile time is over 100 ms, use SQLite FTS5 on the phone |
| Bangla on thermal printers | Image-based receipts on the common printer models | Conjuncts must print correctly, in under 3 seconds |
| Bangla in PDFs | Gotenberg against a PHP PDF library | Use the one with correct conjuncts; Gotenberg is the default |
| Reading supplier bills | 50 real bills through two vision models | Launch photo entry for printed bills when 85% or more of lines come out right; handwritten bills stay manual until proven |
| One-time code delivery | Two SMS gateways tested on every operator | 95% or more delivered within 30 seconds |
| Low-end phone speed | The counter-sale prototype on the device lab | It must meet every speed target before sprint 3 ends |

### Environments, delivery and scaling

**Environments:**

- **Local:** Docker Compose (Laravel Sail) with PostgreSQL, Redis, Typesense, Gotenberg, and MinIO as local S3 storage.
- **Staging:** the same setup as production, seeded with a fake supplier that has 50,000 items, 300 parties and two years of memos, so speed problems show up before shops see them.
- **Production:** a separate cloud account, set up as code. Only the on-call lead can reach production data.

**Delivery:**

- **CI on every pull request:** linting, type checks, unit tests (Pest for PHP, Vitest for TypeScript), the shared fixtures in both languages, tenant-isolation tests, and end-to-end flows (Playwright on web, Maestro on Android).
- **API releases:** zero-downtime deploys. Database changes go in three steps (add, move data, remove the old), so older app versions keep working.
- **Phone releases:** EAS Build, then internal testers, then a Google Play staged rollout. Fixes that touch only JavaScript go out through EAS Update to 10% of devices first.
- **Definition of done:** tests pass, Bangla text is reviewed, the feature works offline and on the 2 GB phone, analytics events are added, and the docs are updated.

**Scaling stages:**

| Stage | Shops | Setup | Rough monthly cost |
| --- | --- | --- | --- |
| A | Up to 200 | One app server, managed PostgreSQL, Redis, one small Typesense node, Gotenberg | About US$150–300 |
| B | 200–2,000 | 2–4 app servers behind a load balancer, separate queue workers, a PostgreSQL read replica, two Typesense nodes | About US$600–1,500 |
| C | More than 2,000 | Laravel Octane, hash partitioning of the largest tables, a separate reporting store, a search cluster | Grows with use; plan it when Stage B is half full |

Costs are estimates and exclude SMS, WhatsApp and AI usage, which grow with each shop's activity.

**Backups and recovery:** at most 5 minutes of data can be lost (point-in-time recovery), and service comes back within 2 hours of a major failure. A restore drill runs every month.
