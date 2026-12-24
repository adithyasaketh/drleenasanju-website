# Setup guide: Bookings, Resources, Testimonials & Feedback

Do this once. Everything runs through the same Google Sheet (`Leena Mentorship Bookings`) and Apps Script deployment.

## 1. Update the Google Apps Script (2 minutes)

1. Open your Google Sheet and go to **Extensions → Apps Script**.
2. Delete everything in the editor, paste the full contents of [`google-apps-script.gs`](google-apps-script.gs) (on GitHub, click **Raw** and copy all of it), and click **Save** 💾.
3. In the function drop-down at the top, select **setup** and click **Run**.
   - Approve permissions if Google asks.
   - Your sheet keeps:
     - **Bookings** and **Summary** tabs (bookings log + totals)
     - **Resources** tab (`gid=46787066`) — default columns added only if empty
     - **Feedback** tab (`gid=1702505915`) — default columns added only if empty
   - Open **Execution log** if you need to copy your **webhook key** again.
4. Click **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**.
   - Keep **Execute as:** `Me`
   - Keep **Who has access:** `Anyone`
   - Your `/exec` Web app URL (`...HvBN2LN/exec`) stays the same!

> **Verify:** Open your `/exec` URL (without `?key=`) in a browser. It should say:
> `Dr. Leena Sanju bookings, resources & feedback backend is running.`
> And `?action=testimonials` returns your featured reviews as JSON.

## 2. Manage Study Resources (`/resources`)

Resources now have their own shareable page: **`https://drleenasanju.in/resources`**.

Edit the **Resources** tab (`gid=46787066`) in your Google Sheet. Recommended columns:

| Title | Category | Description | Link | Show |
| --- | --- | --- | --- | --- |
| High-Yield Revision Tracker | Revision | Weekly tracker I used to finish 3 revisions. | https://drive.google.com/... | Yes |
| GT Mistake Log Template | GT Analysis | Copy this sheet to review every Grand Test. | https://docs.google.com/... | Yes |

- **Updates automatically:** Any change appears on `https://drleenasanju.in/resources` within about 1 minute.
- **Hide a row temporarily:** Set **Show** to `No`.
- **Category filter pills:** Appear automatically when you have 2 or more categories.
- **Clickable links in cells:** Paste a direct Google Drive URL (if a link copied from Instagram sneaks in, the website automatically unwraps it).

## 3. Student Testimonials on the Home Page

Testimonials on **`https://drleenasanju.in/#reviews`** pull automatically from the **Feedback** tab (`gid=1702505915`) using:
- **Name**
- **What helped most** (shown as the quote)
- **Rating (1–5)** and **Session**

**Moderation & privacy:**
- Only rows where **Can feature?** is `Yes` (or blank) appear on the website.
- To hide any row from the website, set **Can feature?** to `No`.
- **Email** and **Suggestions** are **never** exposed publicly.
- New submissions from `https://drleenasanju.in/feedback` clear the cache immediately so approved reviews appear right away.

## 4. Feedback Form Workflow in Cal ID

1. In Cal ID, click **Workflows** in the left sidebar → **+ Add Custom**.
2. **Name:** `Session Feedback Email`
3. **Event types:** Tick both **Strategy & Mentorship Session** and **Grand Test Analysis Session**.
4. **Trigger:** `After event ends` → set to `5 minutes`.
5. **Action:** `Send email to attendee`.
6. Use the feedback link:
   ```
   https://drleenasanju.in/feedback?email={ATTENDEE_EMAIL}&name={ATTENDEE_FIRST_NAME}
   ```
7. Click **Save**.

## 5. Cal ID Settings (Refund Policy, Redirect & Webhook)

### Refund policy (important)
The website and booking-confirmed popup clearly state that **booking amounts are non-refundable if cancelled (reschedule only)**. Match that inside Cal ID:
- Open **each** event → **Apps → Razorpay** → set **Refund Policy** to **Never**.
- Keep **Disable cancelling and rescheduling** turned **OFF** under **Advanced** so students can reschedule from their confirmation email.

### Redirect after booking
For **each** event (**Event → Advanced → Redirect on booking**):
- URL: `https://drleenasanju.in/?booking=confirmed`
- Keep **Forward parameters** turned **ON**.

### Webhook for Bookings log
In Cal ID (**Settings → Developer → Webhooks → New**):
- **Subscriber URL:** `https://script.google.com/macros/s/AKfycbwBaF3r4wSYN0294HoWVHMbIoMyEWEsN2Q3zW6ATWOX3EyneWSD9tyvFW5utHvBN2LN/exec?key=<webhook key>`
- **Triggers:** Booking Created, Booking Paid, Booking Payment Initiated, Booking Rescheduled, Booking Cancelled.
- **Secret:** leave empty.
- Note: Cal ID's "Ping test" showing status `302` is normal for Google Apps Script.

## Quick check

1. Open `https://drleenasanju.in/resources` — verify your live resource cards load.
2. Open `https://drleenasanju.in/#reviews` — verify approved feedback rows appear as testimonial tiles (after redeploying Apps Script **New version**).
3. Test `https://drleenasanju.in/?booking=confirmed&attendeeName=Test` — verify the popup shows the non-refundable / reschedule-only notice.
