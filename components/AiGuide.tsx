import type { ReactNode } from "react";
import CopyAddress from "@/components/CopyAddress";
import { site } from "@/site.config";

const ADDRESS = `${site.url}/mcp`;

// ChatGPT's app may take only letters, numbers and dashes in a name.
const SERVER_NAME = site.aiName.toLowerCase().replace(/[^a-z0-9]+/g, "-");

// Claude has a link that opens its form with the name and address filled in.
const CLAUDE_LINK = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent(
  site.aiName
)}&connectorUrl=${encodeURIComponent(ADDRESS)}`;

function Steps({ children }: { children: ReactNode }) {
  return <ol className="flex list-decimal flex-col gap-4 pl-6 text-lg leading-relaxed">{children}</ol>;
}

function App({ name, note, children }: { name: string; note: string; children: ReactNode }) {
  return (
    <details className="border-t border-rule py-4">
      <summary className="cursor-pointer text-xl">
        {name}
        <span className="block text-base text-chalk-dim">{note}</span>
      </summary>
      <div className="flex flex-col gap-5 pt-5">{children}</div>
    </details>
  );
}

const button = "block rounded-sm bg-foil px-5 py-3 text-center text-lg font-semibold text-ink";
const aside = "text-base leading-relaxed text-chalk-dim";

// Written for someone who has never done this: one thing to do in each step,
// in the words that are on the screen, and what it looks like when it worked.
// What each app allows was read on its maker's help pages in December 2026.
export default function AiGuide() {
  return (
    <section aria-label="How to connect" className="flex flex-col">
      <p className="pb-5 text-lg leading-relaxed">
        Do you use Claude, Gemini or Grok on your phone? You can let it see this album. Then you can ask things like
        &ldquo;Which photos are from the Christmas market?&rdquo; It takes a few minutes, and you only do it once. ChatGPT can do it too, on a computer.
      </p>

      <App name="Claude" note="Works with every Claude plan, the free one too">
        <Steps>
          <li>
            <span className="mb-3 block">
              Tap this button. Claude&apos;s website opens. If it asks, sign in the same way as in your Claude app.
            </span>
            <a href={CLAUDE_LINK} target="_blank" rel="noreferrer" className={button}>
              Add the album to Claude
            </a>
          </li>
          <li>
            You see a form that is already filled in. Tap <b>Continue</b> if you see it, then tap <b>Add</b>.
          </li>
          <li>
            Tap <b>Connect</b>. This album opens.
          </li>
          <li>Type the album password, the same one you use to see the photos.</li>
          <li>Tap your name.</li>
          <li>
            Tap <b>Allow</b>.
          </li>
          <li>
            Open your Claude app, start a new chat and ask: <b>What is in our {site.aiName}?</b>
          </li>
        </Steps>
        <p className={aside}>
          Claude can&apos;t find the album? In the chat, tap <b>+</b>, then <b>Connectors</b>, and switch the album
          on.
        </p>
        <p className={aside}>
          The button opens your Claude app instead of the form? Press and hold the button and choose to open it in
          your browser.
        </p>
        <p className={aside}>
          The free plan has room for one connection like this. On a Claude account from work, the person who runs it
          has to add the album.
        </p>
      </App>

      <App name="Gemini" note="For adults in the US, with their own Google account, in English">
        <Steps>
          <li>
            <span className="mb-3 block">Copy the album&apos;s address.</span>
            <CopyAddress address={ADDRESS} />
          </li>
          <li>
            <span className="mb-3 block">
              Open Gemini&apos;s website. A computer is easiest. The Gemini app on your phone can&apos;t do this part.
            </span>
            <a href="https://gemini.google.com" target="_blank" rel="noreferrer" className={button}>
              Open Gemini
            </a>
          </li>
          <li>
            Choose <b>Settings</b>, then <b>Connected Apps</b>. If it isn&apos;t there, choose{" "}
            <b>Personal Intelligence</b> first.
          </li>
          <li>
            Under <b>Custom apps</b>, choose <b>Add a custom app</b>.
          </li>
          <li>
            Paste the address and choose <b>Next</b>. Say yes to what Google asks. This album opens.
          </li>
          <li>
            Type the album password, tap your name and tap <b>Allow</b>.
          </li>
          <li>
            In the Gemini app on your phone, type <b>@</b>, pick the album and ask your question.
          </li>
        </Steps>
        <p className={aside}>
          No <b>Add a custom app</b>? Google hasn&apos;t given it to every account. It also needs <b>History</b> to
          be on, and doesn&apos;t work with an account from work or school.
        </p>
      </App>

      <App name="Grok" note="With your own Grok account">
        <Steps>
          <li>
            <span className="mb-3 block">Copy the album&apos;s address.</span>
            <CopyAddress address={ADDRESS} />
          </li>
          <li>
            <span className="mb-3 block">
              Open Grok&apos;s website and sign in the same way as in your Grok app. A computer is easiest.
            </span>
            <a href="https://grok.com/connectors" target="_blank" rel="noreferrer" className={button}>
              Open Grok
            </a>
          </li>
          <li>
            Choose <b>New Connector</b>, then <b>Custom</b>.
          </li>
          <li>
            Type <b>{site.aiName}</b> as the name, paste the address and choose <b>Add Connector</b>. This album
            opens.
          </li>
          <li>
            Type the album password, tap your name and tap <b>Allow</b>.
          </li>
          <li>
            Open your Grok app, start a new chat and ask: <b>What is in our {site.aiName}?</b>
          </li>
        </Steps>
        <p className={aside}>
          The album doesn&apos;t open? Let Grok&apos;s website open pop-up windows, then try again.
        </p>
        <p className={aside}>
          The button opens your Grok app instead of the website? Press and hold the button and choose to open it in
          your browser.
        </p>
        <p className={aside}>
          No <b>Custom</b>? It may need a paid Grok plan. On a Grok account from work, the person who runs it has to
          add the album.
        </p>
      </App>

      <App name="ChatGPT" note="On a computer, with ChatGPT Plus or higher">
        <p className="text-lg leading-relaxed">
          This one works in the ChatGPT app on a computer, not on your phone. Open this page on that computer, so you
          can copy the address there.
        </p>
        <Steps>
          <li>
            <span className="mb-3 block">
              Open the ChatGPT app on your computer. If you don&apos;t have it, get it here and sign in.
            </span>
            <a href="https://chatgpt.com/download/" target="_blank" rel="noreferrer" className={button}>
              Get the ChatGPT app
            </a>
          </li>
          <li>
            <span className="mb-3 block">Copy the album&apos;s address.</span>
            <CopyAddress address={ADDRESS} />
          </li>
          <li>
            In the ChatGPT app, open <b>Settings</b>. Type <b>MCP</b> in the search there and choose{" "}
            <b>MCP servers</b>. In some versions it&apos;s under <b>Plugins</b>.
          </li>
          <li>
            Choose <b>Add server</b>, or <b>Add</b> and then <b>Add MCP server</b>.
          </li>
          <li>
            Type <b>{SERVER_NAME}</b> as the name, choose <b>Streamable HTTP</b>, paste the address and choose{" "}
            <b>Save</b>. If you see <b>Restart</b>, choose it.
          </li>
          <li>
            Choose <b>Authenticate</b> next to {SERVER_NAME}. This album opens in your browser.
          </li>
          <li>
            Type the album password, choose your name and choose <b>Allow</b>. The page may say Codex. That is the part
            of ChatGPT that connects.
          </li>
          <li>
            Back in the ChatGPT app, start a new chat, switch from <b>Chat</b> to <b>Work</b> and ask:{" "}
            <b>What is in our {site.aiName}?</b>
          </li>
        </Steps>
        <p className={aside}>
          ChatGPT can&apos;t find the album? Check that <b>Work</b> is chosen, not <b>Chat</b>. If it asks whether it
          may use the album, say yes.
        </p>
        <p className={aside}>
          OpenAI lists this for Plus, Pro, Business, Enterprise and school accounts, not for Free. No computer, or a
          Free account? The free Claude app can connect on your phone.
        </p>
      </App>
    </section>
  );
}
