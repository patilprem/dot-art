import type { EditorAction, PaintProject } from "./types";

const SMEARED_OPACITY_FACTOR = 0.34;

export function applyAction(project: PaintProject, action: EditorAction): PaintProject {
  const now = Date.now();

  switch (action.type) {
    case "ADD_MARKS":
      return { ...project, marks: [...project.marks, ...action.marks], updatedAt: now };
    case "ADD_SMEARS":
      return {
        ...project,
        marks: project.marks.map((mark) =>
          action.affectedMarkIds.includes(mark.id) ? { ...mark, smeared: true, opacity: mark.opacity * SMEARED_OPACITY_FACTOR } : mark,
        ),
        smears: [...project.smears, ...action.smears],
        updatedAt: now,
      };
    case "UPDATE_SIGNATURE":
      return { ...project, signature: action.next, updatedAt: now };
    case "CLEAR_CANVAS":
      return {
        ...project,
        marks: [],
        smears: [],
        signature: undefined,
        updatedAt: now,
      };
  }
}

export function undoAction(project: PaintProject, action: EditorAction): PaintProject {
  const now = Date.now();

  switch (action.type) {
    case "ADD_MARKS": {
      const ids = new Set(action.marks.map((mark) => mark.id));
      return { ...project, marks: project.marks.filter((mark) => !ids.has(mark.id)), updatedAt: now };
    }
    case "ADD_SMEARS": {
      const smearIds = new Set(action.smears.map((smear) => smear.id));
      return {
        ...project,
        smears: project.smears.filter((smear) => !smearIds.has(smear.id)),
        marks: project.marks.map((mark) =>
          action.affectedMarkIds.includes(mark.id)
            ? { ...mark, smeared: false, opacity: Math.min(1, mark.opacity / SMEARED_OPACITY_FACTOR) }
            : mark,
        ),
        updatedAt: now,
      };
    }
    case "UPDATE_SIGNATURE":
      return { ...project, signature: action.previous, updatedAt: now };
    case "CLEAR_CANVAS":
      return { ...action.previousProject, updatedAt: now };
  }
}
