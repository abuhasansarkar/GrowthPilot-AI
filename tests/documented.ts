import { appendFileSync } from "node:fs";
import { expect } from "vitest";
import { compare } from "../apps/api/contract-check";
// Some tests call a controller without HTTP. This wrapper compares each answer
// with the API document, as the interceptor does for real requests.
export function documented<T extends object>(controller: T): T {
  return new Proxy(controller, {
    get(target, name, self) {
      const run: unknown = Reflect.get(target, name, self);
      if (typeof run !== "function") return run;
      return async (...input: unknown[]) => {
        const answer: unknown = await run.apply(self, input);
        if (Reflect.hasMetadata("method", run)) {
          const line = compare(
            target.constructor as Parameters<typeof compare>[0],
            run as Parameters<typeof compare>[1],
            null,
            answer,
          );
          if (line) {
            expect(line.issues, line.op).toEqual([]);
            if (process.env.CONTRACT_LOG)
              appendFileSync(
                process.env.CONTRACT_LOG,
                JSON.stringify(line) + "\n",
              );
          }
        }
        return answer;
      };
    },
  });
}
