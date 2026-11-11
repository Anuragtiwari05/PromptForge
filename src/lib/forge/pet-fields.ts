/** How the PET object is laid out as three cards. Shared by the editable cards and the share page. */

export type PartName = "persona" | "environment" | "task";
export type FieldKind = "text" | "area" | "lines";

export interface PetField {
  key: string;
  label: string;
  kind: FieldKind;
}

export interface PetPart {
  name: PartName;
  title: string;
  hint: string;
  fields: PetField[];
}

export const PET_PARTS: PetPart[] = [
  {
    name: "persona",
    title: "Persona",
    hint: "Who the AI tool acts as",
    fields: [
      { key: "role", label: "Role", kind: "text" },
      { key: "expertise", label: "Expertise", kind: "lines" },
      { key: "tone", label: "Tone", kind: "text" },
    ],
  },
  {
    name: "environment",
    title: "Environment",
    hint: "The situation it works in",
    fields: [
      { key: "project", label: "Project", kind: "area" },
      { key: "stack", label: "Stack", kind: "lines" },
      { key: "existing_code", label: "Existing code", kind: "area" },
      { key: "users", label: "Users", kind: "text" },
      { key: "constraints", label: "Constraints", kind: "lines" },
      { key: "assumptions", label: "Assumptions", kind: "lines" },
    ],
  },
  {
    name: "task",
    title: "Task",
    hint: "Exactly what to do",
    fields: [
      { key: "goal", label: "Goal", kind: "area" },
      { key: "requirements", label: "Requirements", kind: "lines" },
      { key: "steps", label: "Steps", kind: "lines" },
      {
        key: "acceptance_criteria",
        label: "Acceptance criteria",
        kind: "lines",
      },
      { key: "out_of_scope", label: "Out of scope", kind: "lines" },
      { key: "output_format", label: "Output format", kind: "area" },
    ],
  },
];
