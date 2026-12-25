import type { Metadata } from "next";

import { OpportunityCostPrototype } from "@/components/prototype/opportunity-cost-prototype";

export const metadata: Metadata = {
  title: "Opportunity cost prototype | AlphaLearn",
  description: "A small interactive learning experience about opportunity cost.",
};

export default function OpportunityCostPrototypePage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
      <OpportunityCostPrototype />
    </div>
  );
}
