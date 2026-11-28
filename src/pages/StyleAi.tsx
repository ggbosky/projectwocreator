import { Bot, Palette } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { SegmentedTabs } from "@/components/ui/tabs";
import BrandPage from "./Brand";
import SettingsPage from "./Settings";

/** "Můj styl a AI": brand voice (Brand Brain) + AI keys and settings in one place. */
export default function StyleAiPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const tab = location.pathname === "/settings" ? "ai" : "style";
  return (
    <div>
      <div className="mb-6">
        <SegmentedTabs
          value={tab}
          onValueChange={(v) => navigate(v === "ai" ? "/settings" : "/brand")}
          layoutId="style-ai-tabs"
          items={[
            { value: "style", label: <><Palette /> Můj styl</> },
            { value: "ai", label: <><Bot /> AI, klíče a tým</> },
          ]}
        />
      </div>
      {tab === "ai" ? <SettingsPage /> : <BrandPage />}
    </div>
  );
}
