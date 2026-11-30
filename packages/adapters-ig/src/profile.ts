import { entityId } from "@backscroll/ingest";
import type { Adapter, AdapterOutput, ParseContext, SelfIdentity } from "@backscroll/sdk";
import type { LabelRow } from "@backscroll/schema";
import { makeLabel } from "./ads.ts";
import {
  emptyEmit,
  fieldValue,
  findArray,
  labeledFields,
  recordTimestampIso,
  simpleEvent,
} from "./util.ts";

/**
 * Account identity.
 *
 * Also the source of the display name used to tell "sent" from "received" in
 * DMs. PII stays on-device: email and phone are reduced to booleans before they
 * reach the store, and the full values are never written.
 */
export const profileAdapter: Adapter = {
  id: "ig.profile",
  version: "1",
  dataset: "profile",
  title: "Profile",
  description: "Your name, username, bio and account details at export time.",
  formats: ["json"],
  fixtures: ["profile-en", "profile-hi"],
  caveats: ["Email and phone number are reduced to presence flags and never stored."],
  match: (path) => /personal_information\.json$|instagram_profile_information\.json$/i.test(path),
  emptyShape: () => ({ records: 0 }),
  detectIdentity(raw): SelfIdentity | null {
    const row = findArray(raw, ["profile_user", "profile", "user"], 1)[0];
    if (!row) return null;
    const fields = labeledFields(row);
    const handle =
      fieldValue(fields, ["username", "user name", "handle"]) ?? nullable(row["username"]);
    const name =
      fieldValue(fields, ["name", "full name", "display name"]) ?? handle;
    if (!handle && !name) return null;
    return { display_name: name, handle };
  },
  parse(raw, ctx) {
    const rows = findArray(raw, ["profile_user", "profile", "user"], 1);
    const emit = emptyEmit();
    const labels: LabelRow[] = [];
    let parsed = 0;

    rows.forEach((row, index) => {
      const fields = labeledFields(row);
      const handle = fieldValue(fields, ["username", "user name", "handle"]) ?? nullable(row["username"]);
      const name = fieldValue(fields, ["name", "full name", "display name"]) ?? handle;
      if (!handle && !name) return;

      const selfId = "self";
      const display = name ?? handle ?? "you";
      emit.entities.push({
        entity_id: selfId,
        kind: "self",
        canonical_name: display,
        is_self: true,
      });

      const bio = fieldValue(fields, ["bio", "biography", "about"]);
      if (bio) labels.push(makeLabel(ctx, "user", `bio: ${bio}`, null));

      simpleEvent(
        {
          ctx,
          pointer: `profile[${index}]`,
          kind: "profile_change",
          dataset: "profile",
          ts: recordTimestampIso(row),
          direction: "self",
          actor_entity: selfId,
          payload: {
            kind: "profile_snapshot",
            handle,
            display_name: name,
            has_email: hasField(fields, ["email"]),
            has_phone: hasField(fields, ["phone", "mobile", "phone number"]),
            date_of_birth: fieldValue(fields, ["date of birth", "birthday", "dob"]),
            has_bio: Boolean(bio),
          },
        },
        emit,
      );
      parsed += 1;
      void selfId;
    });

    return { events: emit.events, entities: emit.entities, labels, records: parsed };
  },
};

function nullable(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function hasField(fields: ReturnType<typeof labeledFields>, aliases: string[]): boolean {
  const value = fieldValue(fields, aliases);
  return Boolean(value && value.trim() !== "");
}

export const devicesAdapter: Adapter = {
  id: "ig.devices",
  version: "1",
  dataset: "devices",
  title: "Devices",
  description: "Devices and cameras associated with your account.",
  formats: ["json"],
  fixtures: ["devices-en"],
  match: (path) => /\/device_information\/(devices|camera_information)\.json$/i.test(path),
  emptyShape: () => ({ records: 0 }),
  parse(raw, ctx) {
    const rows = findArray(raw, ["devices", "camera"]);
    const emit = emptyEmit();
    let parsed = 0;
    rows.forEach((row, index) => {
      const fields = labeledFields(row);
      simpleEvent(
        {
          ctx,
          pointer: `devices[${index}]`,
          kind: "other",
          dataset: "devices",
          ts: recordTimestampIso(row),
          payload: {
            kind: "device",
            device: fieldValue(fields, ["device", "device name", "model"]),
            user_agent: fieldValue(fields, ["user agent", "useragent"]),
            camera: fieldValue(fields, ["camera", "camera model", "make"]),
          },
        },
        emit,
      );
      parsed += 1;
    });
    return { events: emit.events, records: parsed };
  },
};


/** Profile field changes (bio, username, name) recorded by Meta. */
export const profileHistoryAdapter: Adapter = {
  id: "ig.profile_changes",
  version: "1",
  dataset: "profile_changes",
  title: "Profile changes",
  description: "Changes to your name, username and bio, where Meta records them.",
  formats: ["json"],
  fixtures: ["profile-changes-en"],
  match: (path) => /personal_information\/profile_changes\.json$/i.test(path),
  emptyShape: () => ({ records: 0 }),
  parse(raw, ctx) {
    const rows = findArray(raw, ["profile_profile_change", "changes"]);
    const emit = emptyEmit();
    let parsed = 0;
    rows.forEach((row, index) => {
      const fields = labeledFields(row);
      const text =
        fieldValue(fields, ["new value", "new", "value", "change", "title"]) ??
        (typeof row["title"] === "string" ? row["title"] : null);
      simpleEvent(
        {
          ctx,
          pointer: `changes[${index}]`,
          kind: "profile_change",
          dataset: "profile_changes",
          direction: "self",
          actor_entity: "self",
          ts: recordTimestampIso(row),
          text,
          payload: {
            kind: "profile_change",
            previous: fieldValue(fields, ["previous value", "previous", "old", "old value"]),
            field: fieldValue(fields, ["field", "property"]),
          },
        },
        emit,
      );
      parsed += 1;
    });
    return { events: emit.events, records: parsed };
  },
};
