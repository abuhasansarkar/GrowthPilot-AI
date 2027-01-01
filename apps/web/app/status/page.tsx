import { en as t } from "../en";
import { install } from "../install";
import { Live } from "../live";
import { Site } from "../site";
import { Demo } from "./demo";
export const metadata = { title: "Status" };
export default function Status() {
  return (
    <Site title="Status" intro={t.statusPage.intro}>
      <h2 className="mb-3 text-xl!">Right now</h2>
      <Live />
      {!install().live && (
        <div className="mt-9 max-w-2xl">
          <Demo />
        </div>
      )}
      <h2 className="mt-9 mb-3 text-xl!">What each part does</h2>
      <dl className="card facts max-w-2xl">
        {t.services.map((name, i) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{t.statusPage.parts[i]}</dd>
          </div>
        ))}
      </dl>
      <p className="hint mt-3">{t.statusPage.history}</p>
    </Site>
  );
}
