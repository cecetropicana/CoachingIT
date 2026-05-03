import type { ComponentType } from "react";

type ModuleExports = Record<string, unknown>;

export function pickPreviewComponent(
  moduleExports: ModuleExports,
  preferredExportName: string,
): ComponentType | undefined {
  const fallbackOrder: ComponentType[] = [];
  let preferredMatch: ComponentType | undefined;

  for (const entry of Object.entries(moduleExports)) {
    const exportName = entry[0];
    const exportValue = entry[1];
    if (typeof exportValue !== "function") continue;
    const componentRef = exportValue as ComponentType;
    fallbackOrder.push(componentRef);
    if (exportName === preferredExportName) preferredMatch = componentRef;
  }

  const explicitDefault = moduleExports["default"] as ComponentType | undefined;
  const explicitPreview = moduleExports["Preview"] as ComponentType | undefined;
  return (
    explicitDefault ??
    explicitPreview ??
    preferredMatch ??
    fallbackOrder[fallbackOrder.length - 1]
  );
}
