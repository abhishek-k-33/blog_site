import Link from "next/link";
import logo from "@/assets/logo.svg";

export function Logo() {
  return (
    <Link className="logo" href="/" aria-label="miniblogs, home">
      {/* eslint-disable-next-line @next/next/no-img-element -- an SVG has nothing to optimise */}
      <img src={logo.src} width={44} height={44} alt="" />
      <span>miniblogs</span>
    </Link>
  );
}
