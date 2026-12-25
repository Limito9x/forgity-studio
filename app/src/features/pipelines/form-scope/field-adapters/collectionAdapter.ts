import type { FieldAdapter, PinFieldContext } from "./types";

export const collectionAdapter: FieldAdapter = {
  id: "collection",
  match: (ctx: PinFieldContext) => {
    if (ctx.primitive === "EntityRef" || Boolean(ctx.structType)) {
      return false;
    }
    return ctx.cardinality === "Map" || ctx.cardinality === "Array";
  },
  create: (ctx: PinFieldContext) => {
    if (ctx.cardinality === "Map") {
      return {
        name: ctx.pinId,
        label: ctx.label,
        type: "pin:map",
        defaultValue: ctx.pin.defaultValue ?? {},
        properties: {
          modeKind: "map",
          pinDefaultValue: ctx.pin.defaultValue,
        },
      };
    }

    return {
      name: ctx.pinId,
      label: ctx.label,
      type: "pin:array",
      defaultValue: Array.isArray(ctx.pin.defaultValue)
        ? ctx.pin.defaultValue
        : [],
      properties: {
        modeKind: "array",
        pinDefaultValue: ctx.pin.defaultValue,
        placeholder: "Type and press Enter to add item...",
      },
    };
  },
};
