import { coming } from "../../../packages/contracts/coming";
// A plain list. It never looks like something that can be used today.
export function Coming() {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {coming.map(({ group, items }) => (
        <section key={group} className="card stack tight">
          <h3>{group}</h3>
          <ul className="stack tight text-sm">
            {items.map(([name, text]) => (
              <li key={name}>
                <strong className="block">{name}</strong>
                <span className="text-[#4d605f]">{text}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
