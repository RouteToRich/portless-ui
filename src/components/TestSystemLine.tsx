import { useGatewayHealth } from "@/api/hooks";

/** Shown on every page while the backend says that it is the test system. */
export function TestSystemLine() {
  const { data } = useGatewayHealth();
  if (!data?.test_system) return null;
  return (
    <div role="status" className="px-4 lg:px-6 py-1.5 text-xs font-medium bg-[rgba(245,166,35,0.15)] text-[#f5a623] border-b border-[rgba(245,166,35,0.4)]">
      Test system: nothing here is real. No order, payment or e-mail leaves it.
    </div>
  );
}
