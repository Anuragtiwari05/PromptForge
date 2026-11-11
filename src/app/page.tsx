import { ForgePanel } from "@/components/forge-panel";

export default function Home() {
  return (
    <div className="flex flex-col gap-5">
      <h1 className="max-w-[40ch] font-plate text-xl leading-snug text-balance sm:text-2xl">
        Describe a rough idea in any language and get a precise prompt for the
        AI tool you use.
      </h1>
      <ForgePanel />
    </div>
  );
}
