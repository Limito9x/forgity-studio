import ast
from typing import Any, Dict, List, Optional, Tuple


def normalize_type_and_cardinality(annotation_node: Optional[ast.AST]) -> Tuple[str, str, Optional[List[str]]]:
    """
    Parses an AST annotation node and returns:
      - primitive_type: "Text" | "Number" | "Boolean" | "Struct" | "Unknown"
      - cardinality: "Single" | "Array" | "Map"
      - options: List of string options if Literal[...] is detected, else None
    """
    if annotation_node is None:
        return "Unknown", "Single", None

    # 1. Literal extraction
    options = extract_literal_options(annotation_node)
    if options is not None:
        return "Text", "Single", options

    # 2. Check for Optional[...] / Annotated[...] -> strip wrappers or extract metadata
    if isinstance(annotation_node, ast.Subscript):
        base_id = _get_identifier(annotation_node.value)
        if base_id in ("Annotated", "typing.Annotated"):
            slice_node = annotation_node.slice
            elts = slice_node.elts if isinstance(slice_node, ast.Tuple) else [slice_node]
            first_type, first_card, first_opts = normalize_type_and_cardinality(elts[0]) if elts else ("Text", "Single", None)
            for meta_elt in elts[1:]:
                meta_str = str(_extract_constant_val(meta_elt) or "").lower()
                if "file" in meta_str or "asset" in meta_str or "zip" in meta_str or "archive" in meta_str:
                    return "Asset", first_card, first_opts
            return first_type, first_card, first_opts

        if base_id in ("Optional", "Union"):
            slice_node = annotation_node.slice
            if isinstance(slice_node, ast.Tuple):
                non_none = [e for e in slice_node.elts if not _is_none(e)]
                if len(non_none) == 1:
                    return normalize_type_and_cardinality(non_none[0])
                # Prioritize Map or Array over scalar fallback (e.g. Union[Dict[str, Any], str] -> Map)
                for candidate in non_none:
                    c_type, c_card, c_opts = normalize_type_and_cardinality(candidate)
                    if c_card in ("Map", "Array"):
                        return c_type, c_card, c_opts
                if non_none:
                    return normalize_type_and_cardinality(non_none[0])
            else:
                return normalize_type_and_cardinality(slice_node)

    # 3. Python 3.10+ pipe union: e.g. str | None or dict | str
    if isinstance(annotation_node, ast.BinOp) and isinstance(annotation_node.op, ast.BitOr):
        left, right = annotation_node.left, annotation_node.right
        if _is_none(right):
            return normalize_type_and_cardinality(left)
        if _is_none(left):
            return normalize_type_and_cardinality(right)
        l_type, l_card, l_opts = normalize_type_and_cardinality(left)
        r_type, r_card, r_opts = normalize_type_and_cardinality(right)
        if l_card in ("Map", "Array"):
            return l_type, l_card, l_opts
        if r_card in ("Map", "Array"):
            return r_type, r_card, r_opts
        return l_type, l_card, l_opts

    # 4. List / Sequence / Set -> Array
    if isinstance(annotation_node, ast.Subscript):
        base_id = _get_identifier(annotation_node.value)
        if base_id in ("List", "list", "Sequence", "Set", "set"):
            inner_type, _, inner_options = normalize_type_and_cardinality(annotation_node.slice)
            return inner_type if inner_type != "Unknown" else "Text", "Array", inner_options
        if base_id in ("Dict", "dict", "Mapping"):
            return "Text", "Map", None

    # 5. Base identifier matching
    id_name = _get_identifier(annotation_node).lower()
    if id_name in ("file", "asset", "uploadfile"):
        return "Asset", "Single", None
    elif id_name in ("str", "string", "path", "filepath"):
        return "Text", "Single", None
    elif id_name in ("int", "float", "number"):
        return "Number", "Single", None
    elif id_name in ("bool", "boolean"):
        return "Boolean", "Single", None
    elif id_name in ("dict", "map", "mapping"):
        return "Text", "Map", None
    elif id_name in ("list", "tuple", "set", "array"):
        return "Text", "Array", None

    return "Text", "Single", None


def extract_literal_options(node: ast.AST) -> Optional[List[str]]:
    """Extracts string values if node is Literal['a', 'b', ...]"""
    if isinstance(node, ast.Subscript):
        base_id = _get_identifier(node.value)
        if base_id in ("Literal", "typing.Literal"):
            slice_node = node.slice
            elts = slice_node.elts if isinstance(slice_node, ast.Tuple) else [slice_node]
            options: List[str] = []
            for elt in elts:
                val = _extract_constant_val(elt)
                if val is not None:
                    options.append(str(val))
            return options if options else None
    return None


_UNRESOLVABLE = object()


def _extract_literal_recursive(
    node: Optional[ast.AST],
    module_constants: Optional[Dict[str, Any]] = None,
) -> Any:
    """Recursively extracts JSON-safe static Python literals without eval()."""
    if node is None:
        return None
    if isinstance(node, ast.Constant):
        if isinstance(node.value, (str, int, float, bool)) or node.value is None:
            return node.value
        return _UNRESOLVABLE
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        inner = _extract_literal_recursive(node.operand, module_constants)
        if isinstance(inner, (int, float)) and not isinstance(inner, bool):
            return -inner if isinstance(node.op, ast.USub) else +inner
        return _UNRESOLVABLE
    if isinstance(node, (ast.List, ast.Tuple)):
        items = []
        for elt in node.elts:
            val = _extract_literal_recursive(elt, module_constants)
            if val is _UNRESOLVABLE:
                return _UNRESOLVABLE
            items.append(val)
        return items
    if isinstance(node, ast.Dict):
        res: Dict[str, Any] = {}
        for k, v in zip(node.keys, node.values):
            if k is None:
                return _UNRESOLVABLE
            kval = _extract_literal_recursive(k, module_constants)
            vval = _extract_literal_recursive(v, module_constants)
            if kval is _UNRESOLVABLE or vval is _UNRESOLVABLE or kval is None:
                return _UNRESOLVABLE
            res[str(kval)] = vval
        return res
    if isinstance(node, ast.Name):
        if node.id == "None":
            return None
        if node.id == "True":
            return True
        if node.id == "False":
            return False
        if module_constants and node.id in module_constants:
            return module_constants[node.id]
        return _UNRESOLVABLE
    return _UNRESOLVABLE


def extract_default_value(
    default_node: Optional[ast.AST],
    module_constants: Optional[Dict[str, Any]] = None,
) -> Any:
    """Safely extracts static default values (including nested dict/list & module constants) without eval()."""
    val = _extract_literal_recursive(default_node, module_constants)
    return None if val is _UNRESOLVABLE else val


def extract_module_constants(tree: ast.AST) -> Dict[str, Any]:
    """Collects top-level static literal assignments (e.g. DEFAULT_MAP = {...}) for default resolution."""
    constants: Dict[str, Any] = {}
    for node in getattr(tree, "body", []):
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            val = _extract_literal_recursive(node.value, constants)
            if val is not _UNRESOLVABLE:
                constants[node.targets[0].id] = val
        elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name) and node.value is not None:
            val = _extract_literal_recursive(node.value, constants)
            if val is not _UNRESOLVABLE:
                constants[node.target.id] = val
    return constants


def _extract_constant_val(node: ast.AST) -> Any:
    if isinstance(node, ast.Constant):
        return node.value
    return None


def _get_identifier(node: ast.AST) -> str:
    if isinstance(node, ast.Name):
        return node.id
    elif isinstance(node, ast.Attribute):
        return f"{_get_identifier(node.value)}.{node.attr}"
    return ""


def _is_none(node: ast.AST) -> bool:
    if isinstance(node, ast.Constant) and node.value is None:
        return True
    if isinstance(node, ast.Name) and node.id == "None":
        return True
    return False


def extract_map_key_value_types(annotation_node: Optional[ast.AST]) -> Tuple[str, str]:
    """Extracts (key_type, value_type) for Dict / Mapping types."""
    if annotation_node is None:
        return "Text", "Text"

    # Unwrap Optional/Union/Annotated
    if isinstance(annotation_node, ast.Subscript):
        base_id = _get_identifier(annotation_node.value)
        if base_id in ("Optional", "Union"):
            slice_node = annotation_node.slice
            if isinstance(slice_node, ast.Tuple):
                for e in slice_node.elts:
                    if not _is_none(e):
                        return extract_map_key_value_types(e)
            else:
                return extract_map_key_value_types(slice_node)

        if base_id in ("Annotated", "typing.Annotated"):
            slice_node = annotation_node.slice
            elts = slice_node.elts if isinstance(slice_node, ast.Tuple) else [slice_node]
            if elts:
                return extract_map_key_value_types(elts[0])

        if base_id in ("Dict", "dict", "Mapping"):
            slice_node = annotation_node.slice
            if isinstance(slice_node, ast.Tuple) and len(slice_node.elts) >= 2:
                k_type, _, _ = normalize_type_and_cardinality(slice_node.elts[0])
                v_node = slice_node.elts[1]
                v_type, _, _ = normalize_type_and_cardinality(v_node)

                v_ident = _get_identifier(v_node).lower()
                if "path" in v_ident or "file" in v_ident or "asset" in v_ident:
                    v_type = "Asset"
                elif v_ident in ("str", "string"):
                    v_type = "Text"

                key_res = k_type if k_type != "Unknown" else "Text"
                val_res = v_type if v_type != "Unknown" else "Text"
                return key_res, val_res

    return "Text", "Text"
