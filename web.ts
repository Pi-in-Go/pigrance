import { defineFacet, registerSkin, renderBrandMark } from "@pig-roam/app/v1/web";
import { LUMON_CSS } from "./src/styles";
import { CAST_CSS } from "./src/casting";
import { DICTATION_CSS } from "./src/dictation";
import { REVIEW_CSS } from "./src/review";
import { mountLumonStudioFloor } from "./src/studio-view";

const skin = "lumon.studio";
export default defineFacet((host) => {
  // Selecting a conversation or sending a prompt makes Roam navigate to Coding.
  // Keep the walkable space mounted independently of those chat route changes.
  let floor = true;
  const changes = new EventTarget();
  function navigate(route: string) {
    floor = route === "floor";
    if (!floor) host.shell.setRoute(route);
    changes.dispatchEvent(new Event("change"));
  }
  function enter() {
    host.shell.setActiveSkin(skin);
    navigate("floor");
  }
  const unregister = registerSkin({
    id: skin,
    label: "Pigrance · Floor B2",
    harnessId: "pig-lumon",
    description: "Walk the studio, assign desks and meet the team.",
    css: LUMON_CSS + CAST_CSS + DICTATION_CSS + REVIEW_CSS,
    slots: {
      chrome(el, { shell }) {
        const bar = document.createElement("header");
        bar.className = "b2 b2-header";
        const brand = document.createElement("div");
        brand.className = "b2-brand";
        renderBrandMark(brand, { compact: true });
        const nav = document.createElement("nav");
        nav.ariaLabel = "Studio views";
        for (const [id, label] of [
          ["floor", "3D Studio Floor"],
          ["coding", "2D Coding"],
          ["settings", "Settings"],
          ["admin", "Admin"],
        ]) {
          const btn = document.createElement("button");
          btn.dataset.route = id;
          btn.textContent = label;
          btn.onclick = () => {
            navigate(id === "settings" ? "floor" : id);
            if (id === "settings") changes.dispatchEvent(new Event("settings"));
          };
          nav.append(btn);
        }
        const exit = document.createElement("button");
        exit.textContent = "Default UI ↗";
        exit.onclick = () => {
          floor = true;
          shell.setActiveSkin(null);
        };
        bar.append(brand, nav, exit);
        el.replaceChildren(bar);
        const update = () => {
          const active = floor ? "floor" : shell.getState().activeRoute;
          nav
            .querySelectorAll("button")
            .forEach((btn) => (btn.ariaPressed = String(btn.dataset.route === active)));
        };
        update();
        changes.addEventListener("change", update);
        const unsub = shell.subscribe(update);
        return () => {
          unsub();
          changes.removeEventListener("change", update);
          bar.remove();
        };
      },
      layout(el, { shell }) {
        const grid = document.createElement("div");
        grid.className = "b2-grid";
        const side = document.createElement("aside");
        side.dataset.slot = "sidebar";
        const main = document.createElement("main");
        main.dataset.slot = "main";
        grid.append(side, main);
        const stage = document.createElement("section");
        stage.className = "b2 b2-floor";
        el.replaceChildren(grid, stage);
        let dispose: (() => void) | undefined;
        function update() {
          grid.hidden = floor;
          stage.hidden = !floor;
          if (floor && !dispose) dispose = mountLumonStudioFloor(stage, shell);
          if (!floor) {
            dispose?.();
            dispose = undefined;
          }
        }
        const settings = () => stage.dispatchEvent(new Event("settings"));
        update();
        changes.addEventListener("change", update);
        changes.addEventListener("settings", settings);
        return () => {
          changes.removeEventListener("change", update);
          changes.removeEventListener("settings", settings);
          dispose?.();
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
