const PREFS_STORAGE_KEY = 'uld_tool_prefs_v1';
const MAX_RECENT_TOOLS = 4;

export interface ToolPreferences {
  pinnedToolIds: string[];
  recentToolIds: string[];
}

function normalizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim() && !seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return result;
}

export function getToolPreferences(): ToolPreferences {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return { pinnedToolIds: [], recentToolIds: [] };
    }
    const parsed = JSON.parse(raw) as Partial<ToolPreferences>;
    return {
      pinnedToolIds: normalizeStringArray(parsed.pinnedToolIds),
      recentToolIds: normalizeStringArray(parsed.recentToolIds).slice(0, MAX_RECENT_TOOLS),
    };
  } catch {
    return { pinnedToolIds: [], recentToolIds: [] };
  }
}

function saveToolPreferences(prefs: ToolPreferences): ToolPreferences {
  const sanitized: ToolPreferences = {
    pinnedToolIds: normalizeStringArray(prefs.pinnedToolIds),
    recentToolIds: normalizeStringArray(prefs.recentToolIds).slice(0, MAX_RECENT_TOOLS),
  };
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota errors safely.
  }
  return sanitized;
}

export function togglePinnedTool(toolId: string): ToolPreferences {
  const current = getToolPreferences();
  const exists = current.pinnedToolIds.includes(toolId);
  const pinnedToolIds = exists
    ? current.pinnedToolIds.filter((id) => id !== toolId)
    : [...current.pinnedToolIds, toolId];
  return saveToolPreferences({
    ...current,
    pinnedToolIds,
  });
}

export function recordRecentTool(toolId: string): ToolPreferences {
  const current = getToolPreferences();
  const filtered = current.recentToolIds.filter((id) => id !== toolId);
  const recentToolIds = [toolId, ...filtered].slice(0, MAX_RECENT_TOOLS);
  return saveToolPreferences({
    ...current,
    recentToolIds,
  });
}
