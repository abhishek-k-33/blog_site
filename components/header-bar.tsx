import { Logo } from "./logo";

/** The bar with the drawn line under it. The children are what stands at the right. */
export function HeaderBar({ children }: { children?: React.ReactNode }) {
  return (
    <header className="top">
      <div className="wrap top-row">
        <Logo />
        {children}
      </div>
    </header>
  );
}
