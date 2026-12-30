import type { Metadata, Viewport } from "next";
import { Literata, Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

const literata = Literata({ variable: "--font-literata", subsets: ["latin"] });
const schibsted = Schibsted_Grotesk({ variable: "--font-schibsted", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "DocLLM", template: "%s | DocLLM" },
  description: "Ask a PDF a question and see the exact lines the answer came from.",
};

export const viewport: Viewport = { themeColor: "#1f4d3e" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${literata.variable} ${schibsted.variable} antialiased`}>
      <body className="font-sans">{children}</body>
    </html>
  );
}
