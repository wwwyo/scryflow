import { World } from "@iwsdk/core";
import projectOptions from "virtual:iwsdk-project";
import { GuideSystem } from "./guide.ts";

const world = await World.create(
  document.getElementById("scene-container") as HTMLDivElement,
  projectOptions,
);
world.registerSystem(GuideSystem);
