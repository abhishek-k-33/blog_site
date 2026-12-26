import Link from "next/link";
import { SiteFrame } from "../site-frame";

/** For paused accounts. The frame says why they are paused. */
export const CannotWrite = () => (
  <SiteFrame>
    <h1 className="mt-8 text-t5">You cannot write right now</h1>
    <p className="mt-3 mb-6 text-t3">Everything you wrote before is still there.</p>
    <Link className="btn" href="/me">
      Your page
    </Link>
  </SiteFrame>
);
