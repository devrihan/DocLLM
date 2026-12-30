// Builds public/sample.pdf, a made-up library handbook to try the app with.
import { writeFileSync } from "node:fs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const PAGES = [
  ["Harbour Street Library", [
    ["", "Member handbook. This is a fictional library, written as a sample document for DocLLM."],
    ["Joining", "Membership is free for anyone who lives, works or studies in the harbour district. Bring one photo ID and one proof of address dated within the last three months. Children under 12 need a parent or guardian to sign the form. Your card is ready the same day and stays valid for three years."],
    ["Opening hours", "The library opens at 9:00 and closes at 20:00 from Monday to Friday. On Saturdays it closes at 17:00. It is closed on Sundays, except during the exam season in May and June, when the reading room opens from 10:00 to 16:00."],
    ["Guests", "You may bring one guest at a time into the reading room. Guests can read anything on the open shelves but cannot borrow."],
  ]],
  ["Borrowing", [
    ["How many and how long", "You can borrow up to eight items at once. Books are lent for 21 days, films and games for 7 days, and magazines for 3 days. Reference books marked with a green spine label never leave the building."],
    ["Renewing", "You can renew a book twice, online or at the desk, unless another member has reserved it. Each renewal adds 14 days counted from the day you renew. Films, games and magazines cannot be renewed."],
    ["Reserving", "Reservations are free. We hold a reserved item at the front desk for five working days and send one reminder on the third day. After that it goes to the next person in the queue."],
    ["Instruments", "The library also lends eleven musical instruments, including two violins and a cello. Instruments are lent for 30 days against a refundable deposit of 40 pounds."],
  ]],
  ["Late, lost and damaged items", [
    ["Late returns", "There is a grace period of two days. After that, a late book costs 20 pence a day and a late film or game costs 50 pence a day. Charges stop at 6 pounds per item. Members under 16 are never charged for late returns."],
    ["When borrowing is paused", "If you owe more than 10 pounds, borrowing is paused until the balance is below that amount. You can still use the reading room and the computers while borrowing is paused."],
    ["Lost items", "An item is treated as lost when it is 45 days overdue. We charge the replacement price plus 3 pounds for processing. If you find the item within six months, we refund the replacement price but not the processing charge."],
    ["Damage", "Please tell the desk about damage rather than repairing it yourself, because household tape harms paper. Ordinary wear is never charged."],
  ]],
  ["Rooms, computers and quiet", [
    ["Study rooms", "There are four study rooms. Each seats up to six people and can be booked for two hours a day, up to 14 days ahead. A booking is released if nobody arrives within 15 minutes."],
    ["Computers and printing", "Sessions on the public computers last 60 minutes and extend automatically when nobody is waiting. Black and white printing costs 10 pence a page and colour costs 35 pence. The first five black and white pages each week are free for students."],
    ["The quiet floor", "The second floor is silent. Calls, group work and food are welcome in the ground floor cafe instead. Covered drinks are allowed everywhere except beside the map collection."],
    ["Contact", "Write to the desk team or ask in person. We aim to answer written questions within two working days."],
  ]],
];

const pdf = await PDFDocument.create();
pdf.setTitle("Harbour Street Library handbook");
const serif = await pdf.embedFont(StandardFonts.TimesRoman);
const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
const ink = rgb(0.1, 0.13, 0.12);

for (const [i, [title, sections]] of PAGES.entries()) {
  const page = pdf.addPage([595, 842]);
  let y = 742;
  page.drawText(title, { x: 72, y, size: 25, font: bold, color: ink });
  y -= 46;
  for (const [heading, body] of sections) {
    if (heading) {
      page.drawText(heading, { x: 72, y, size: 14, font: bold, color: ink });
      y -= 22;
    }
    let line = "";
    for (const word of [...body.split(" "), null]) {
      if (word === null || serif.widthOfTextAtSize(`${line} ${word}`, 12) > 451) {
        page.drawText(line, { x: 72, y, size: 12, font: serif, color: ink });
        y -= 18;
        line = word ?? "";
      } else {
        line = line ? `${line} ${word}` : word;
      }
    }
    y -= 20;
  }
  page.drawText(String(i + 1), { x: 294, y: 48, size: 10, font: serif, color: ink });
}
writeFileSync("public/sample.pdf", await pdf.save());
