import Sidebar from "@/components/sidebar/Sidebar";
import FlowClient from "@/components/flow/FlowClient";

export default function FlowPage() {
  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0B0F14]">
      <Sidebar />
      <FlowClient />
    </div>
  );
}