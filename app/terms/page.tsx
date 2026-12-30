import type { Metadata } from "next";
import {
  LegalLayout,
  LegalList,
  LegalSection,
} from "@/components/LegalLayout";
import { GITHUB_ISSUES_URL, OG_IMAGE_ALT } from "@/lib/site";

const LAST_UPDATED = "December 30, 2026";

const TITLE = "Terms of Service | K-Pin";
const DESCRIPTION =
  "Terms of Service for K-Pin, a free travel utility that converts Korean place searches and Google Maps links into Naver Map links.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: {
    canonical: "/terms",
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/terms",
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

export default function TermsPage() {
  return (
    <LegalLayout title="Terms of Service" lastUpdated={LAST_UPDATED}>
      <LegalSection heading="1. Acceptance of these Terms">
        <p>
          By using K-Pin (the &ldquo;Service&rdquo;), available at
          k-pin-theta.vercel.app, you agree to these Terms of Service. If you
          do not agree, please do not use the Service.
        </p>
      </LegalSection>

      <LegalSection heading="2. What K-Pin is">
        <p>
          K-Pin is an independent, free travel utility that helps visitors
          find Korean places and open them in Naver Map. K-Pin is not
          affiliated with, endorsed by, or sponsored by NAVER Corp., Google,
          Meta/Instagram, or Kakao. NAVER Map, Google Maps, Instagram, and
          other names are trademarks of their respective owners.
        </p>
      </LegalSection>

      <LegalSection heading="3. Using the Service">
        <p>
          You agree to use K-Pin only for lawful, personal purposes. You must
          not:
        </p>
        <LegalList
          items={[
            "send automated, bulk, or abusive requests, or try to bypass rate limits;",
            "probe, scan, or attempt to access non-public parts of the Service or other systems;",
            "use the Service to spam, harass, or mislead others.",
          ]}
        />
      </LegalSection>

      <LegalSection heading="4. Accuracy of place information">
        <p>
          K-Pin uses automated lookup and AI services to guess Korean place
          names, addresses, and links from your text or links. Results may be
          inaccurate, outdated, or incomplete — for example, when a place has
          closed, moved, or been renamed. Always double-check details in Naver
          Map or with the business before you travel. Some results may be
          shown as a &ldquo;Preview Mode&rdquo; fallback when lookup services
          are unavailable.
        </p>
      </LegalSection>

      <LegalSection heading="5. Third-party services and links">
        <p>
          The Service links to third-party services such as NAVER Map, Google,
          Kakao, and Google Gemini. Your use of those services is subject to
          their own terms and privacy policies. We are not responsible for
          third-party content, availability, or accuracy.
        </p>
      </LegalSection>

      <LegalSection heading="6. Features that may change">
        <p>
          Features may be added, changed, limited, or removed at any time
          without notice. For example, screenshot scanning is currently hidden
          while its AI service is not enabled.
        </p>
      </LegalSection>

      <LegalSection heading="7. Intellectual property">
        <p>
          The K-Pin name, design, and code belong to the K-Pin project. All
          third-party trademarks, logos, and map data belong to their
          respective owners.
        </p>
      </LegalSection>

      <LegalSection heading="8. Service availability">
        <p>
          The Service is provided &ldquo;as is&rdquo; and &ldquo;as
          available&rdquo;, without warranties of any kind, whether express or
          implied, including fitness for a particular purpose, accuracy, and
          uninterrupted availability. We do not guarantee that the Service
          will always be available or error-free.
        </p>
      </LegalSection>

      <LegalSection heading="9. Limitation of liability">
        <p>
          To the fullest extent permitted by applicable law, K-Pin and its
          operators are not liable for any indirect, incidental, or
          consequential damages, or for any loss arising from your use of, or
          reliance on, the Service — including missed directions, wrong place
          names, or unavailable links.
        </p>
      </LegalSection>

      <LegalSection heading="10. Changes to these Terms">
        <p>
          We may update these Terms from time to time. The &ldquo;Last
          updated&rdquo; date at the top of this page shows when they last
          changed. Continuing to use the Service after an update means you
          accept the revised Terms.
        </p>
      </LegalSection>

      <LegalSection heading="11. Contact">
        <p>
          Questions about these Terms can be raised through public GitHub
          Issues at{" "}
          <a
            href={GITHUB_ISSUES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#818CF8] underline decoration-[#818CF8]/40 underline-offset-2 transition hover:text-indigo-300"
          >
            github.com/sn556311-beep/k-pin/issues
          </a>
          .
        </p>
      </LegalSection>
    </LegalLayout>
  );
}
