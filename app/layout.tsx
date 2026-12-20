import type { Metadata, Viewport } from "next";
import { Fraunces, Karla } from "next/font/google";
import { site } from "@/site.config";
import "./globals.css";

// Display face, used in exactly two places: the title on the sign-in screen
// and the header wordmark. Its soft axis carries the warmth so nothing else
// has to decorate.
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

// Everything else. Open apertures and a tall x-height keep it readable at the
// sizes older guests need on a phone.
const karla = Karla({
  variable: "--font-karla",
  subsets: ["latin"],
});

// The picture a chat app shows when the album's link is shared. /preview.jpg is
// the one thing the album serves without the password, and only once the admin
// has chosen a photo for it; until then there is nothing there and the link
// shows as plain text.
export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: site.metaTitle,
  description: site.description,
  openGraph: {
    title: site.metaTitle,
    description: site.description,
    type: "website",
    images: ["/preview.jpg"],
  },
  twitter: { card: "summary_large_image", images: ["/preview.jpg"] },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: site.themeColor,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fraunces.variable} ${karla.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
