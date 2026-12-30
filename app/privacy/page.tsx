import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What DocLLM and Wanderlist store, where it goes and how to have it deleted.",
};

const EMAIL = "rihanswork@gmail.com";
const link = "underline decoration-line underline-offset-4 hover:decoration-ink";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="font-serif text-2xl font-semibold">{title}</h2>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

const List = ({ children }: { children: React.ReactNode }) => (
  <ul className="list-disc space-y-2 pl-5 marker:text-muted">{children}</ul>
);

export default function Privacy() {
  return (
    <div className="min-h-dvh bg-desk px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="on-desk font-serif text-xl font-semibold text-white">DocLLM</Link>
        <main className="mt-6 bg-white px-6 py-10 leading-relaxed [overflow-wrap:anywhere] sm:px-14 sm:py-14">
          <h1 className="font-serif text-4xl font-semibold">Privacy</h1>
          <p className="mt-4">
            This page covers two apps by the same developer, DocLLM (this website) and Wanderlist (an Android app).
            They share one Google sign-in and one database. Neither has ads, and your data is never sold.
          </p>
          <p className="mt-3 text-sm text-muted">Last updated 30 December 2026</p>

          <Section title="Signing in with Google">
            <p>
              Google shares your name, email address and profile picture. We use them to know which account is yours.
              We don&apos;t get your password, or access to your Gmail, Drive or anything else in your Google account.
            </p>
            <p>
              Because the apps share a database, signing in to either one creates a single account, with a basic
              Wanderlist profile holding your name and email.
            </p>
          </Section>

          <Section title="DocLLM">
            <List>
              <li><strong>Your documents and chats</strong> are kept in your browser, not on our server. Reading scanned pages also happens in your browser. Deleting a document, or clearing this site&apos;s data, removes them.</li>
              <li><strong>When you use an AI feature,</strong> such as a question, quiz, podcast or spoken answer, the text it needs is sent through our server to Google Gemini. This can include large parts of the document. We don&apos;t keep a copy.</li>
              <li><strong>Google may use that text</strong> to improve its products, and people at Google may review it, because DocLLM may run on Gemini&apos;s free service. Please don&apos;t use AI features on confidential or sensitive documents.</li>
              <li><strong>When you add a web page,</strong> our server fetches it for you.</li>
              <li><strong>Usage counts:</strong> we store how many times a day you use each AI feature, to apply the daily limits.</li>
              <li><strong>Cookies</strong> are only used to keep you signed in.</li>
            </List>
          </Section>

          <Section title="Wanderlist">
            <List>
              <li><strong>What you save</strong> is stored in our database: your profile and avatar, places with their notes, trips, and your buddies and invites, including the email addresses you invite. Buddies you accept can see and edit your places and trips.</li>
              <li><strong>Your location</strong> is only read while the app is open and only if you allow it. It isn&apos;t saved to your account. If you plan a day starting from where you are, that position is sent with the request and may reach the AI service below.</li>
              <li><strong>AI suggestions and plans</strong> send the details they need, such as place names, notes, dates and budget, through our server to Groq, an AI service.</li>
              <li><strong>Maps and place search</strong> use OpenStreetMap and Photon, which receive your searches and the map area you view. Avatars come from DiceBear, and links can open Google Maps or Google Search.</li>
            </List>
          </Section>

          <Section title="Who handles the data">
            <p>
              Supabase runs the sign-in and database, and Vercel hosts this website. Like most hosts, they keep
              technical logs, such as IP addresses. They, and the services named above, have their own privacy policies.
            </p>
          </Section>

          <Section title="Seeing or deleting your data">
            <p>
              Email <a className={link} href={`mailto:${EMAIL}`}>{EMAIL}</a> from the address you signed in with to ask
              for a copy of your data, or to have your account and everything stored with it deleted. We keep it until
              you ask. You can also remove the apps&apos; access in your{" "}
              <a className={link} href="https://myaccount.google.com/connections">Google account settings</a>.
            </p>
          </Section>
        </main>
      </div>
    </div>
  );
}
