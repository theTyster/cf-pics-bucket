import type { Metadata } from "next";
import Link from "next/link";
import AiConnections from "@/components/AiConnections";
import AiGuide from "@/components/AiGuide";
import { site } from "@/site.config";

export const metadata: Metadata = {
  title: `Use with AI · ${site.metaTitle}`,
  robots: { index: false },
};

export default function AiPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 px-5 py-8">
      <Link href="/" className="text-base text-chalk-dim underline underline-offset-4">
        Back to the album
      </Link>
      <h1 className="font-display text-[2.25rem] font-light leading-tight">Use the album with your AI app</h1>
      <AiGuide />
      <section aria-label="What it can do" className="flex flex-col gap-3 border-t border-rule pt-6">
        <h2 className="font-display text-2xl font-light">What it can and can&apos;t do</h2>
        <ul className="flex list-disc flex-col gap-2 pl-6 text-lg leading-relaxed">
          <li>It sees the photos, who added them and the comments.</li>
          <li>If you allow it, it can add a comment under your name when you ask.</li>
          <li>It can&apos;t change or remove anything.</li>
          <li>To add photos from your phone, use the album. A phone app can&apos;t hand its files over.</li>
          <li>The photos it looks at go to the company that makes the app.</li>
        </ul>
      </section>
      <AiConnections />
    </main>
  );
}
