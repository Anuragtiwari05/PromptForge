import { ForgePanel } from "@/components/forge-panel";
import { Hero } from "@/components/hero";

export default function Home() {
  return (
    <div className="flex flex-col gap-10 sm:gap-14">
      <Hero />
      <ForgePanel />
    </div>
  );
}
