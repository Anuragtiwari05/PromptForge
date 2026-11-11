import { PET_PARTS } from "@/lib/forge/pet-fields";
import type { Pet } from "@/lib/forge/schemas";

type Section = Record<string, string | string[]>;

/** The PET breakdown as three read-only cards. */
export function SharedPet({ pet }: { pet: Pet }) {
  return (
    <section aria-label="PET breakdown" className="flex flex-col gap-4">
      <ol className="grid gap-4 lg:grid-cols-3">
        {PET_PARTS.map((part) => {
          const section = pet[part.name] as unknown as Section;
          return (
            <li
              key={part.name}
              className="flex min-w-0 flex-col gap-3 rounded-md border border-line bg-raised p-4"
            >
              <div className="flex flex-col">
                <h3 className="text-base font-semibold">{part.title}</h3>
                <p className="text-sm text-muted-foreground">{part.hint}</p>
              </div>
              <dl className="flex flex-col gap-3 text-sm">
                {part.fields.map((field) => {
                  const value = section[field.key];
                  const items = Array.isArray(value)
                    ? value.filter(Boolean)
                    : null;
                  return (
                    <div key={field.key} className="flex flex-col gap-1">
                      <dt className="text-muted-foreground">{field.label}</dt>
                      <dd className="min-w-0">
                        {items ? (
                          items.length === 0 ? (
                            <span className="text-muted-foreground">None</span>
                          ) : (
                            <ul className="flex list-disc flex-col gap-0.5 pl-4">
                              {items.map((item, i) => (
                                <li key={`${i}-${item}`}>{item}</li>
                              ))}
                            </ul>
                          )
                        ) : (
                          <span>{String(value || "None")}</span>
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
