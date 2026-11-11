"use client";

import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { petSchema, type Pet } from "@/lib/forge/schemas";
import { createTransition } from "@/lib/motion";

type PartName = "persona" | "environment" | "task";
type Kind = "text" | "area" | "lines";

interface Field {
  key: string;
  label: string;
  kind: Kind;
}

const PARTS: Array<{
  name: PartName;
  title: string;
  hint: string;
  fields: Field[];
}> = [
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

type Section = Record<string, string | string[]>;

function getSection(pet: Pet, part: PartName): Section {
  return pet[part] as unknown as Section;
}

function setField(
  pet: Pet,
  part: PartName,
  key: string,
  value: string | string[],
): Pet {
  return { ...pet, [part]: { ...getSection(pet, part), [key]: value } } as Pet;
}

const inputClass =
  "console-input block w-full rounded-sm border border-line bg-background px-3 py-2 text-sm leading-relaxed text-foreground transition-colors duration-150 outline-none hover:border-line-strong focus:border-line-strong focus-visible:outline-none";

/**
 * The PET breakdown as three cards: Persona, Environment, Task. They reveal one
 * after another once, then stay calm. Each card has an edit mode; after editing,
 * "Rebuild prompt" makes a new prompt from the edited PET with no new questions.
 * Remount with a new `key` when a new PET arrives, so the drafts start fresh.
 */
export function PetCards({
  pet,
  reveal,
  busy,
  onRebuild,
}: {
  pet: Pet;
  /** Reveal the cards in sequence (live generation) or show them at once. */
  reveal: boolean;
  busy: boolean;
  onRebuild: (pet: Pet) => void;
}) {
  const reduced = useReducedMotion() ?? false;
  const [draft, setDraft] = useState<Pet>(pet);
  const [editing, setEditing] = useState<PartName | null>(null);

  const dirty = JSON.stringify(draft) !== JSON.stringify(pet);
  const valid = petSchema.safeParse(draft).success;
  const animate = reveal && !reduced;

  return (
    <section aria-label="PET breakdown" className="flex flex-col gap-4">
      <motion.ol
        className="grid gap-4 lg:grid-cols-3"
        initial="hidden"
        animate="show"
        variants={{
          hidden: {},
          show: { transition: { staggerChildren: animate ? 0.35 : 0 } },
        }}
      >
        {PARTS.map((part) => {
          const section = getSection(draft, part.name);
          const isEditing = editing === part.name;
          return (
            <motion.li
              key={part.name}
              variants={{
                hidden: { opacity: animate ? 0 : 1, y: animate ? 12 : 0 },
                show: {
                  opacity: 1,
                  y: 0,
                  transition: createTransition(reduced, "base", "out"),
                },
              }}
              className="flex min-w-0 flex-col gap-3 rounded-md border border-line bg-raised p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col">
                  <h3 className="text-base font-semibold">{part.title}</h3>
                  <p className="text-sm text-muted-foreground">{part.hint}</p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  aria-label={`${isEditing ? "Finish editing" : "Edit"} ${part.title}`}
                  onClick={() => setEditing(isEditing ? null : part.name)}
                >
                  {isEditing ? "Done" : "Edit"}
                </Button>
              </div>

              <dl className="flex flex-col gap-3 text-sm">
                {part.fields.map((field) => {
                  const value = section[field.key];
                  const id = `pet-${part.name}-${field.key}`;
                  return (
                    <div key={field.key} className="flex flex-col gap-1">
                      <dt>
                        <label
                          htmlFor={isEditing ? id : undefined}
                          className="text-muted-foreground"
                        >
                          {field.label}
                        </label>
                      </dt>
                      <dd className="min-w-0">
                        {isEditing ? (
                          field.kind === "text" ? (
                            <input
                              id={id}
                              type="text"
                              value={String(value ?? "")}
                              onChange={(e) =>
                                setDraft(
                                  setField(
                                    draft,
                                    part.name,
                                    field.key,
                                    e.target.value,
                                  ),
                                )
                              }
                              className={inputClass}
                            />
                          ) : (
                            <textarea
                              id={id}
                              rows={field.kind === "lines" ? 4 : 3}
                              value={
                                Array.isArray(value)
                                  ? value.join("\n")
                                  : String(value ?? "")
                              }
                              aria-describedby={
                                field.kind === "lines"
                                  ? `${id}-hint`
                                  : undefined
                              }
                              onChange={(e) =>
                                setDraft(
                                  setField(
                                    draft,
                                    part.name,
                                    field.key,
                                    field.kind === "lines"
                                      ? e.target.value.split("\n")
                                      : e.target.value,
                                  ),
                                )
                              }
                              className={`${inputClass} resize-y`}
                            />
                          )
                        ) : Array.isArray(value) ? (
                          value.filter(Boolean).length === 0 ? (
                            <span className="text-muted-foreground">None</span>
                          ) : (
                            <ul className="flex list-disc flex-col gap-0.5 pl-4">
                              {value.filter(Boolean).map((item, i) => (
                                <li key={`${i}-${item}`}>{item}</li>
                              ))}
                            </ul>
                          )
                        ) : (
                          <span>{String(value || "None")}</span>
                        )}
                        {isEditing && field.kind === "lines" && (
                          <span
                            id={`${id}-hint`}
                            className="mt-1 block text-sm text-muted-foreground"
                          >
                            One item per line.
                          </span>
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </motion.li>
          );
        })}
      </motion.ol>

      {dirty && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line-strong px-4 py-3 text-sm">
          <p className="text-muted-foreground">
            {valid
              ? "You edited the breakdown. Rebuild the prompt to use your changes."
              : "Role, project and goal can't be empty."}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                setDraft(pet);
                setEditing(null);
              }}
            >
              Discard changes
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={busy || !valid}
              onClick={() =>
                onRebuild({
                  ...draft,
                  persona: {
                    ...draft.persona,
                    expertise: draft.persona.expertise.filter((l) => l.trim()),
                  },
                  environment: {
                    ...draft.environment,
                    stack: draft.environment.stack.filter((l) => l.trim()),
                    constraints: draft.environment.constraints.filter((l) =>
                      l.trim(),
                    ),
                    assumptions: draft.environment.assumptions.filter((l) =>
                      l.trim(),
                    ),
                  },
                  task: {
                    ...draft.task,
                    requirements: draft.task.requirements.filter((l) =>
                      l.trim(),
                    ),
                    steps: draft.task.steps.filter((l) => l.trim()),
                    acceptance_criteria: draft.task.acceptance_criteria.filter(
                      (l) => l.trim(),
                    ),
                    out_of_scope: draft.task.out_of_scope.filter((l) =>
                      l.trim(),
                    ),
                  },
                })
              }
            >
              Rebuild prompt
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
