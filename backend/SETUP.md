# Setup guide: Bookings, Resources & Feedback

Do this once. Everything runs through the same Google Sheet (`Leena Mentorship Bookings`) and Apps Script deployment.

## 1. Update the Google Apps Script (2 minutes)

1. Open your Google Sheet and go to **Extensions → Apps Script**.
2. Delete everything in the editor, paste the full contents of [`google-apps-script.gs`](google-apps-script.gs) (on GitHub, click **Raw** and copy all of it), and click **Save** 💾.
3. In the function drop-down at the top, select **setup** and click **Run**.
   - Approve permissions if Google asks.
   - Your sheet now keeps:
     - **Bookings** and **Summary** tabs (bookings log + totals)
     - **Resources** tab (`gid=46787066`) — default columns added only if empty
     - **Feedback** tab (`gid=1702505915`) — default columns added only if empty
   - Open **Execution log** if you need to copy your **webhook key** again.
4. Click **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**.
   - Keep **Execute as:** `Me`
   - Keep **Who has access:** `Anyone`
   - Your `/exec` Web app URL stays the same!

> **Verify:** Open your `/exec` URL (without `?key=`) in a browser. It should say:
> `Dr. Leena Sanju bookings, resources & feedback backend is running.`

## 2. Manage Study Resources on the Website

Edit the **Resources** tab (`gid=46787066`) in your Google Sheet. Recommended columns:

| Title | Category | Description | Link | Show |
| --- | --- | --- | --- | --- |
| High-Yield Revision Tracker | Revision | Weekly tracker I used to finish 3 revisions. | https://drive.google.com/... | Yes |
| GT Mistake Log Template | GT Analysis | Copy this sheet to review every Grand Test. | https://docs.google.com/... | Yes |

- **Updates automatically:** Any change appears on `drleenasanju.in/#resources` within about 1 minute.
- **Hide a row temporarily:** Set **Show** to `No`.
- **Category filter pills:** Appear automatically on the site when you have 2 or more categories.
- **Clickable links in cells:** If you paste a Google Drive link directly onto a title cell instead of a separate **Link** column, the script still picks it up.

## 3. Add the Feedback Form to Cal ID Events

Use a Cal ID **Workflow** so every student automatically gets the feedback link right after their session ends:

1. In Cal ID, click **Workflows** in the left sidebar → **+ Add Custom**.
2. **Name:** `Session Feedback Email`
3. **Event types:** Tick both **Strategy & Mentorship Session** and **Grand Test Analysis Session**.
4. **Trigger:** `After event ends` → set to `15 minutes`.
5. **Action:** `Send email to attendee`.
6. Paste this message (the `{ATTENDEE_EMAIL}` and `{ATTENDEE_FIRST_NAME}` tags fill themselves in):

   **Subject:** `How was your mentorship session?`

   **Body:**
   ```
   Hi {ATTENDEE_FIRST_NAME},

   Thank you for joining our 1-on-1 mentorship session today! I hope it gave you clarity for your next steps.

   Could you spare 1 minute to share your feedback?
   https://drleenasanju.in/feedback?email={ATTENDEE_EMAIL}&name={ATTENDEE_FIRST_NAME}

   Wishing you the very best for NEET PG!
   – Dr. Leena Sanju
   ```

7. Click **Save**.

Every submission goes straight into the **Feedback** tab (`gid=1702505915`) with: Submitted on, Name, Email, Session, Rating (1–5), What helped most, Suggestions, Can feature? (`Yes`/`No`), and Source.

> **Pre-booking questions (optional):** If you also add custom questions inside an event (**Event → Advanced → Booking questions**), those answers are automatically appended to the **Notes** column of the **Bookings** tab via the webhook.

## 4. Cal ID Redirect & Webhook (if not done yet)

### Redirect after booking
For **each** event (**Event → Advanced → Redirect on booking**):
- URL: `https://drleenasanju.in/?booking=confirmed`
- Keep **Forward parameters** turned **ON**.

### Webhook for Bookings log
In Cal ID (**Settings → Developer → Webhooks → New**):
- **Subscriber URL:** `<Web app URL>?key=<webhook key>`
- **Triggers:** Booking Created, Booking Paid, Booking Payment Initiated, Booking Rescheduled, Booking Cancelled. *(Optionally tick Form Submitted if you use a Cal ID Routing Form.)*
- **Secret:** leave empty.
- Note: Cal ID's "Ping test" showing status `302` is normal for Google Apps Script.

## Quick check

1. Add 1 row in **Resources** (`gid=46787066`) and refresh `https://drleenasanju.in/#resources` after ~1 minute.
2. Open `https://drleenasanju.in/feedback`, submit a test review, and check that a row appears in **Feedback** (`gid=1702505915`).
