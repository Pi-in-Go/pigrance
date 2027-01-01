import { defineFacet, registerSkin, renderBrandMark } from "@pig-roam/app/v1/web";
import { LUMON_CSS } from "./src/styles";
import { CAST_CSS } from "./src/casting";
import { mountLumonStudioFloor } from "./src/studio-view";

const skin = "lumon.studio";
export default defineFacet((host) => {
  const changes = new EventTarget();
  const enter = () => host.shell.setActiveSkin(skin);
  const unregister = registerSkin({
    id: skin,
    label: "Pigrance · Floor B2",
    harnessId: "pig-lumon",
    description: "Talk games into existence with a team of pigs.",
    css: LUMON_CSS + CAST_CSS,
    slots: {
      chrome(el, { shell }) {
        const bar = document.createElement("header");
        bar.className = "b2 b2-header";
        const brand = document.createElement("div");
        brand.className = "b2-brand";
        renderBrandMark(brand, { compact: true });
        const button = (label: string, click: () => void) => {
          const b = document.createElement("button");
          b.textContent = label;
          b.onclick = click;
          return b;
        };
        bar.append(
          brand,
          button("Settings", () => changes.dispatchEvent(new Event("settings"))),
          button("PiG Roam ↗", () => shell.setActiveSkin(null)),
        );
        el.replaceChildren(bar);
        return () => bar.remove();
      },
      layout(el, { shell }) {
        // Roam's own pages stay out of sight: the studio covers whatever they show.
        const grid = document.createElement("div");
        grid.className = "b2-grid";
        grid.hidden = true;
        const side = document.createElement("aside");
        side.dataset.slot = "sidebar";
        const main = document.createElement("main");
        main.dataset.slot = "main";
        grid.append(side, main);
        const stage = document.createElement("section");
        stage.className = "b2 b2-floor";
        el.replaceChildren(grid, stage);
        const dispose = mountLumonStudioFloor(stage, shell);
        const settings = () => stage.dispatchEvent(new Event("settings"));
        changes.addEventListener("settings", settings);
        return () => {
          changes.removeEventListener("settings", settings);
          dispose();
          el.replaceChildren();
        };
      },
    },
  });
  const palette = host.registerPaletteAction({
    id: "lumon.enter-studio",
    label: "Enter Pigrance (Floor B2)",
    category: "Pigrance",
    keywords: "pigrance lumon severance office game studio",
    run: enter,
  });
  const toolbar = host.registerChromeToolbarItem({
    id: "lumon.launch-btn",
    order: 40,
    render(el) {
      const button = document.createElement("button");
      button.className = "pg-small-action";
      button.textContent = "Pigrance";
      button.onclick = enter;
      el.append(button);
      return () => button.remove();
    },
  });
  return () => {
    toolbar();
    palette();
    unregister();
  };
});
