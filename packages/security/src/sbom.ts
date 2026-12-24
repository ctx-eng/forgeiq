import type { PackageManifestScan } from "./malware.js";

export interface CycloneDxSbom {
  bomFormat: "CycloneDX";
  specVersion: "1.5";
  serialNumber?: string;
  version: 1;
  metadata: {
    timestamp: string;
    component?: { type: "application"; name?: string };
    tools?: Array<{ name: string; version?: string }>;
  };
  components: Array<{
    type: "library";
    name: string;
    version: string;
    purl?: string;
    scope?: "required" | "optional" | "dev";
    properties?: Array<{ name: string; value: string }>;
  }>;
}

function npmPurl(name: string, version: string): string {
  if (name.startsWith("@")) {
    const [scope, pkg] = name.slice(1).split("/");
    return `pkg:npm/%40${encodeURIComponent(scope ?? "")}/${encodeURIComponent(pkg ?? "")}@${encodeURIComponent(version)}`;
  }
  return `pkg:npm/${encodeURIComponent(name)}@${encodeURIComponent(version)}`;
}

function scopeFor(dependencyType: string): "required" | "optional" | "dev" {
  switch (dependencyType) {
    case "devDependencies":
      return "dev";
    case "optionalDependencies":
      return "optional";
    default:
      return "required";
  }
}

/**
 * The version to emit for a component: the resolved lockfile version when
 * available, falling back to the declared range from the manifest.
 */
function componentVersion(dep: PackageManifestScan["dependencies"][number]): string {
  return dep.resolvedVersion ?? dep.range;
}

/**
 * Builds a CycloneDX 1.5 SBOM from collected npm dependency inventory.
 *
 * When dependency entries carry a `resolvedVersion` (populated from a
 * lockfile via {@link resolveLockfileVersions}), the resolved version is
 * emitted instead of the declared range. Components are deduplicated by
 * `name@version` so the same package resolved to the same version across
 * multiple manifests appears only once.
 */
export function buildCycloneDxSbom(
  scans: PackageManifestScan[],
  options: { name?: string; now?: Date } = {}
): CycloneDxSbom {
  const components = new Map<string, CycloneDxSbom["components"][number]>();
  for (const manifest of scans) {
    for (const dep of manifest.dependencies) {
      const version = componentVersion(dep);
      const key = `${dep.name}@${version}`;
      if (components.has(key)) continue;
      components.set(key, {
        type: "library",
        name: dep.name,
        version,
        purl: npmPurl(dep.name, version),
        scope: scopeFor(dep.dependencyType),
        properties: [
          { name: "forgeiq:ecosystem", value: dep.ecosystem },
          { name: "forgeiq:manifest", value: dep.manifestPath },
          { name: "forgeiq:dependency-type", value: dep.dependencyType },
          ...(dep.resolvedVersion
            ? [{ name: "forgeiq:resolved-version", value: dep.resolvedVersion }]
            : [])
        ]
      });
    }
  }
  return {
    bomFormat: "CycloneDX",
    specVersion: "1.5",
    version: 1,
    metadata: {
      timestamp: (options.now ?? new Date()).toISOString(),
      ...(options.name ? { component: { type: "application" as const, name: options.name } } : {}),
      tools: [{ name: "forgeiq-security", version: "0.2.4" }]
    },
    components: [...components.values()].sort((a, b) => a.name.localeCompare(b.name))
  };
}
