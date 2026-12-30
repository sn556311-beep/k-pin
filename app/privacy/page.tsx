import type { Metadata } from "next";
import {
  LegalLayout,
  LegalList,
  LegalSection,
} from "@/components/LegalLayout";
import { GITHUB_ISSUES_URL, OG_IMAGE_ALT } from "@/lib/site";

const LAST_UPDATED = "December 30, 2026";

const TITLE = "Privacy Policy | K-Pin";
const DESCRIPTION =
  "How K-Pin handles searches, pasted Google Maps links, locally saved places, and abuse-prevention data. No account required.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: {
    canonical: "/privacy",
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/privacy",
    siteName: "K-Pin",
    type: "website",
    images: [
      { url: "/opengraph-image", width: 1200, height: 630, alt: OG_IMAGE_ALT },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: [
      { url: "/opengraph-image", width: 1200, height: 630, alt: OG_IMAGE_ALT },
    ],
  },
};

export default function PrivacyPage() {
  return (
    <LegalLayout title="Privacy Policy" lastUpdated={LAST_UPDATED}>
      <LegalSection heading="1. No account required">
        <p>
          K-Pin is a free travel utility that helps visitors to South Korea
          find Korean places and open them in Naver Map. K-Pin does not offer
          accounts or sign-up, and does not ask for your name, email address,
          phone number, or payment details.
        </p>
      </LegalSection>

      <LegalSection heading="2. Searches and links you submit">
        <p>
          When you search for a place name or paste a Google Maps link, the
          text or URL you enter is sent to K-Pin&apos;s server (hosted on
          Vercel) so it can be turned into a Korean place name and a Naver Map
          link. To do this, the server may forward the relevant text or link
          to:
        </p>
        <LegalList
          items={[
            <>
              <strong className="font-medium text-[#F3F4F6]">
                Kakao Local API (Kakao Corp.)
              </strong>{" "}
              — Korean business name and road-address lookup, when configured.
            </>,
            <>
              <strong className="font-medium text-[#F3F4F6]">
                Google Maps / Google link servers
              </strong>{" "}
              — to expand shortened Google Maps links (for example
              maps.app.goo.gl) and read the place name or coordinates.
            </>,
            <>
              <strong className="font-medium text-[#F3F4F6]">
                Google Gemini API (Google)
              </strong>{" "}
              — to understand typos and normalize place names into a Korean
              search query.
            </>,
          ]}
        />
        <p>
          These services process requests under their own terms and privacy
          policies. K-Pin does not keep a database of your search queries or
          pasted links.
        </p>
      </LegalSection>

      <LegalSection heading="3. Places you save (Pins)">
        <p>
          Places you save, along with any memo you write, are stored only in
          your browser&apos;s localStorage under the key{" "}
          <code className="rounded bg-[#1E1F23] px-1.5 py-0.5 text-[12px] text-[#D1D5DB]">
            kpin_saved_places_v1
          </code>
          . They are not uploaded to or kept on K-Pin&apos;s servers. You can
          delete them at any time from the saved list, or by clearing your
          browser&apos;s site data.
        </p>
      </LegalSection>

      <LegalSection heading="4. Screenshot scanning">
        <p>
          Screenshot scanning is currently turned off in the app. If it is
          enabled in the future, an image you choose would be resized in your
          browser, sent to K-Pin&apos;s server, and forwarded to the Google
          Gemini API solely to identify the Korean place shown in it. Images
          would not be stored permanently by K-Pin.
        </p>
      </LegalSection>

      <LegalSection heading="5. Technical data and abuse prevention">
        <p>
          Like most websites, our hosting provider (Vercel) processes standard
          technical information such as your IP address, browser type, and
          request timestamps in server logs for security and reliability. To
          prevent abuse, the Service keeps a short-lived, in-memory rate-limit
          counter keyed by IP address (20 requests per 10 minutes). Those
          counters expire automatically after at most 10 minutes and are not
          written to a database by K-Pin.
        </p>
      </LegalSection>

      <LegalSection heading="6. Usage analytics">
        <p>
          K-Pin uses Vercel Analytics to collect privacy-friendly, aggregated
          usage events (for example, whether a search succeeded, the type of
          search used, and whether a place was saved). Vercel Analytics does
          not use cookies to track you across websites.
        </p>
      </LegalSection>

      <LegalSection heading="7. Links to other services">
        <p>
          The &ldquo;Open in Naver Map&rdquo; buttons open NAVER Map (the app
          or map.naver.com), and Google Maps links you paste relate to
          Google&apos;s services. Once you leave K-Pin, the information you
          share with those services is governed by their own policies. K-Pin
          is not affiliated with NAVER Corp., Google, Instagram, or Kakao.
        </p>
      </LegalSection>

      <LegalSection heading="8. Children's privacy">
        <p>
          K-Pin is not directed to children under 13, and we do not knowingly
          collect personal information from children.
        </p>
      </LegalSection>

      <LegalSection heading="9. Changes to this policy">
        <p>
          We may update this policy as the Service changes. When we do, the
          &ldquo;Last updated&rdquo; date at the top of this page will change.
          Significant changes will be noted on this page.
        </p>
      </LegalSection>

      <LegalSection heading="10. Contact">
        <p>
          Questions or privacy requests can be sent through public GitHub
          Issues at{" "}
          <a
            href={GITHUB_ISSUES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#818CF8] underline decoration-[#818CF8]/40 underline-offset-2 transition hover:text-indigo-300"
          >
            github.com/sn556311-beep/k-pin/issues
          </a>
          . Please do not include sensitive personal information in a public
          issue.
        </p>
      </LegalSection>
    </LegalLayout>
  );
}
