import copy
import math
import sympy as sp


METHOD_NAMES = {
    "gauss_seq": "Метод Гаусса (последовательное исключение по столбцам)",
    "gauss_opt": "Метод Гаусса (оптимальное исключение неизвестных)",
    "gauss_jordan": "Метод Гаусса — Жордана (диагональная схема)",
}

_SUB_DIGITS = str.maketrans("0123456789", "₀₁₂₃₄₅₆₇₈₉")


def _sub(num) -> str:
    return str(num).translate(_SUB_DIGITS)


def _validate_matrix_and_vector(a_mat, b_vec):
    if not a_mat or not isinstance(a_mat, list):
        raise ValueError("Матрица коэффициентов A не задана")
    n = len(a_mat)
    if n < 2 or n > 8:
        raise ValueError("Размерность системы n должна быть от 2 до 8")
    if not b_vec or len(b_vec) != n:
        raise ValueError(f"Размерность столбца свободных членов B должна быть равна {n}")

    clean_a = []
    for r_idx, row in enumerate(a_mat):
        if not isinstance(row, list) or len(row) != n:
            raise ValueError(f"Строка {r_idx + 1} матрицы A должна содержать {n} элементов")
        clean_row = []
        for c_idx, val in enumerate(row):
            fval = float(val)
            if not math.isfinite(fval):
                raise ValueError(f"Некорректное число в матрице A[{r_idx + 1}, {c_idx + 1}]")
            clean_row.append(fval)
        clean_a.append(clean_row)

    clean_b = []
    for r_idx, val in enumerate(b_vec):
        fval = float(val)
        if not math.isfinite(fval):
            raise ValueError(f"Некорректное число в столбце B[{r_idx + 1}]")
        clean_b.append(fval)

    return n, clean_a, clean_b


def _build_augmented(a_mat, b_vec):
    return [row[:] + [b_vec[idx]] for idx, row in enumerate(a_mat)]


def _compute_exact_and_conditioning(a_mat, b_vec):
    """Точное решение через рациональную арифметику SymPy, определитель и число обусловленности."""
    n = len(a_mat)
    sym_a = sp.Matrix([[sp.nsimplify(v, rational=True) for v in row] for row in a_mat])
    sym_b = sp.Matrix([sp.nsimplify(v, rational=True) for v in b_vec])

    det_val = float(sym_a.det().evalf())
    if abs(det_val) < 1e-15:
        raise ValueError("Определитель матрицы A равен нулю (система вырождена или не имеет единственного решения)")

    exact_sol = sym_a.LUsolve(sym_b)
    x_exact = [float(exact_sol[i].evalf()) for i in range(n)]

    norm_a_inf = max(sum(abs(v) for v in row) for row in a_mat)
    inv_a = sym_a.inv()
    inv_a_float = [[float(inv_a[i, j].evalf()) for j in range(n)] for i in range(n)]
    norm_inv_inf = max(sum(abs(v) for v in row) for row in inv_a_float)
    cond_inf = norm_a_inf * norm_inv_inf

    return x_exact, det_val, cond_inf, norm_a_inf, norm_inv_inf


def _ensure_nonzero_pivot(m, i, n):
    """Если диагональный элемент a_ii == 0, переставляет ведущую строку с первой ненулевой строкой ниже."""
    if abs(m[i][i]) >= 1e-14:
        return None
    for swap_r in range(i + 1, n):
        if abs(m[swap_r][i]) >= 1e-14:
            m[i], m[swap_r] = m[swap_r], m[i]
            return swap_r + 1
    raise ValueError(
        f"Нулевой ведущий диагональный элемент a{_sub(i + 1)}{_sub(i + 1)} = 0 на шаге {i + 1} (невозможно продолжить без вырождения)"
    )


def _forward_gauss_seq(aug, n):
    """
    Метод Гаусса последовательного исключения неизвестных по столбцам
    по схеме единственного деления с единичными диагональными элементами (кроме ã_nn).
    Для i = 1..(n-1):
      1) ã_ij = a_ij / a_ii, j = i..(n+1)
      2) ã_kj = a_kj − ã_ij · a_ki, k = (i+1)..n, j = i..(n+1)
    """
    m = copy.deepcopy(aug)
    steps = []
    div_count = 0
    mul_sub_count = 0

    for i in range(n - 1):
        swapped_with = _ensure_nonzero_pivot(m, i, n)
        pivot = m[i][i]
        ii_sub = f"{_sub(i + 1)}{_sub(i + 1)}"

        # 1. Деление ведущей i-й строки на диагональный элемент a_ii
        for j in range(i, n + 1):
            m[i][j] = m[i][j] / pivot
            div_count += 1
        m[i][i] = 1.0

        # 2. Вычитание из ведомых строк k = (i+1)..n
        multipliers = []
        for k in range(i + 1, n):
            factor = m[k][i]
            multipliers.append({
                "row": k + 1,
                "label": f"a{_sub(k + 1)}{_sub(i + 1)}",
                "factor": factor,
            })
            for j in range(i, n + 1):
                m[k][j] = m[k][j] - m[i][j] * factor
                mul_sub_count += 1
            m[k][i] = 0.0

        swap_note = f" (перестановка строк {i + 1} ↔ {swapped_with})" if swapped_with else ""
        steps.append({
            "step": i + 1,
            "pivot_index": i + 1,
            "pivot_value": pivot,
            "action": (
                f"Шаг {i + 1}{swap_note}: деление строки {i + 1} на ведущий элемент a{ii_sub} = {pivot:.6g} "
                f"(ã{ii_sub} = 1) и обнуление столбца {i + 1} в строках {i + 2}..{n}"
            ),
            "multipliers": multipliers,
            "matrix": copy.deepcopy(m),
        })

    return m, steps, div_count, mul_sub_count


def _backward_gauss_seq(m, n):
    """
    Обратный ход метода последовательного исключения Гаусса (из лекции, стр. 5):
      x_n = ã_{n, n+1} / ã_{n, n}
      x_i = ã_{i, n+1} − ∑_{j=i+1..n} ã_{ij} · x_j,  i = (n-1)..1
    """
    if abs(m[n - 1][n - 1]) < 1e-14:
        raise ValueError(f"Нулевой диагональный элемент ã{_sub(n)}{_sub(n)} при обратном ходе")

    x = [0.0] * n
    back_steps = []
    div_count = 1

    x[n - 1] = m[n - 1][n] / m[n - 1][n - 1]
    back_steps.append({
        "index": n,
        "var": f"x{_sub(n)}",
        "formula": (
            f"x{_sub(n)} = ã{_sub(n)},{_sub(n + 1)} / ã{_sub(n)},{_sub(n)} = "
            f"{m[n - 1][n]:.6g} / {m[n - 1][n - 1]:.6g}"
        ),
        "value": x[n - 1],
    })

    for i in range(n - 2, -1, -1):
        s = sum(m[i][j] * x[j] for j in range(i + 1, n))
        x[i] = m[i][n] - s
        back_steps.append({
            "index": i + 1,
            "var": f"x{_sub(i + 1)}",
            "formula": (
                f"x{_sub(i + 1)} = ã{_sub(i + 1)},{_sub(n + 1)} − ∑ ã{_sub(i + 1)},ⱼ·xⱼ = "
                f"{m[i][n]:.6g} − ({s:.6g})"
            ),
            "value": x[i],
        })

    return x, back_steps, div_count


def _forward_gauss_opt(aug, n):
    """
    Метод оптимального исключения Гаусса
    с неединичными диагональными элементами.
    Ведущая i-я строка НЕ делится на ведущий элемент a_ii.
    Для i = 1..(n-1) и k = (i+1)..n:
      1) ã_ki = a_ki / a_ii (новый коэффициент преобразования k-й строки)
      2) ã_kj = a_kj − ã_ki · a_ij, j = i..(n+1)
    """
    m = copy.deepcopy(aug)
    steps = []
    div_count = 0
    mul_sub_count = 0

    for i in range(n - 1):
        swapped_with = _ensure_nonzero_pivot(m, i, n)
        pivot = m[i][i]
        ii_sub = f"{_sub(i + 1)}{_sub(i + 1)}"

        multipliers = []
        for k in range(i + 1, n):
            tilde_aki = m[k][i] / pivot
            div_count += 1
            multipliers.append({
                "row": k + 1,
                "label": f"ã{_sub(k + 1)}{_sub(i + 1)}",
                "factor": tilde_aki,
            })
            m[k][i] = 0.0
            for j in range(i + 1, n + 1):
                m[k][j] = m[k][j] - tilde_aki * m[i][j]
                mul_sub_count += 1

        swap_note = f" (перестановка строк {i + 1} ↔ {swapped_with})" if swapped_with else ""
        steps.append({
            "step": i + 1,
            "pivot_index": i + 1,
            "pivot_value": pivot,
            "action": (
                f"Шаг {i + 1}{swap_note}: строка {i + 1} не делится (a{ii_sub} = {pivot:.6g}); "
                f"вычислены ãₖ,{_sub(i + 1)} = aₖ,{_sub(i + 1)} / a{ii_sub} и обнулён столбец {i + 1} под диагональю"
            ),
            "multipliers": multipliers,
            "matrix": copy.deepcopy(m),
        })

    return m, steps, div_count, mul_sub_count


def _backward_gauss_opt(m, n):
    """
    Обратный ход метода оптимального исключения Гаусса (из лекции, стр. 2–3):
      x_n = ã_{n, n+1} / ã_{n, n}
      x_i = (ã_{i, n+1} − ∑_{j=i+1..n} ã_{ij} · x_j) / ã_{ii},  i = (n-1)..1
    """
    x = [0.0] * n
    back_steps = []
    div_count = 0

    for i in range(n - 1, -1, -1):
        diag = m[i][i]
        ii_sub = f"{_sub(i + 1)},{_sub(i + 1)}"
        if abs(diag) < 1e-14:
            raise ValueError(f"Нулевой диагональный элемент ã{ii_sub} при обратном ходе")
        if i == n - 1:
            x[i] = m[i][n] / diag
            div_count += 1
            back_steps.append({
                "index": i + 1,
                "var": f"x{_sub(n)}",
                "formula": (
                    f"x{_sub(n)} = ã{_sub(n)},{_sub(n + 1)} / ã{_sub(n)},{_sub(n)} = "
                    f"{m[i][n]:.6g} / {diag:.6g}"
                ),
                "value": x[i],
            })
        else:
            s = sum(m[i][j] * x[j] for j in range(i + 1, n))
            x[i] = (m[i][n] - s) / diag
            div_count += 1
            back_steps.append({
                "index": i + 1,
                "var": f"x{_sub(i + 1)}",
                "formula": (
                    f"x{_sub(i + 1)} = (ã{_sub(i + 1)},{_sub(n + 1)} − ∑ ã{_sub(i + 1)},ⱼ·xⱼ) / ã{ii_sub} = "
                    f"({m[i][n]:.6g} − ({s:.6g})) / {diag:.6g}"
                ),
                "value": x[i],
            })

    return x, back_steps, div_count


def _forward_gauss_jordan(aug, n):
    """
    Метод Гаусса — Жордана.
    Матрица A приводится к диагональному виду Ã = diag[ã₁₁, ã₂₂, …, ãₙₙ]
    по формулам оптимального исключения по столбцам для всех ведомых строк k ≠ i (над и под диагональю):
      ã_kj = a_kj − (a_ki / a_ii) · a_ij = a_kj − ã_ki · a_ij
    """
    m = copy.deepcopy(aug)
    steps = []
    div_count = 0
    mul_sub_count = 0

    for i in range(n):
        swapped_with = _ensure_nonzero_pivot(m, i, n)
        pivot = m[i][i]
        ii_sub = f"{_sub(i + 1)}{_sub(i + 1)}"

        multipliers = []
        for k in range(n):
            if k == i:
                continue
            tilde_aki = m[k][i] / pivot
            div_count += 1
            multipliers.append({
                "row": k + 1,
                "label": f"ã{_sub(k + 1)}{_sub(i + 1)}",
                "factor": tilde_aki,
            })
            m[k][i] = 0.0
            for j in range(i + 1, n + 1):
                m[k][j] = m[k][j] - tilde_aki * m[i][j]
                mul_sub_count += 1

        swap_note = f" (перестановка строк {i + 1} ↔ {swapped_with})" if swapped_with else ""
        steps.append({
            "step": i + 1,
            "pivot_index": i + 1,
            "pivot_value": pivot,
            "action": (
                f"Шаг {i + 1}{swap_note}: обнуление столбца {i + 1} над и под диагональю (строки k ≠ {i + 1}) "
                f"по формуле ãₖⱼ = aₖⱼ − ãₖ,{_sub(i + 1)} · a{_sub(i + 1)},ⱼ"
            ),
            "multipliers": multipliers,
            "matrix": copy.deepcopy(m),
        })

    return m, steps, div_count, mul_sub_count


def _backward_gauss_jordan(m, n):
    """
    Обратный ход (АОХ) метода Гаусса — Жордана (из лекции):
    Полученная диагональная матрица Ã = diag[ã₁₁, ã₂₂, …, ãₙₙ] позволяет найти корни
    непосредственным делением:
      x_i = ã_{i, n+1} / ã_{ii},  i = 1..n
    """
    x = [0.0] * n
    back_steps = []
    div_count = 0

    for i in range(n):
        diag = m[i][i]
        ii_sub = f"{_sub(i + 1)},{_sub(i + 1)}"
        if abs(diag) < 1e-14:
            raise ValueError(f"Нулевой диагональный элемент ã{ii_sub} при обратном ходе")
        x[i] = m[i][n] / diag
        div_count += 1
        back_steps.append({
            "index": i + 1,
            "var": f"x{_sub(i + 1)}",
            "formula": (
                f"x{_sub(i + 1)} = ã{_sub(i + 1)},{_sub(n + 1)} / ã{ii_sub} = "
                f"{m[i][n]:.6g} / {diag:.6g}"
            ),
            "value": x[i],
        })

    return x, back_steps, div_count


def solve_slae(a_mat, b_vec, method: str = "gauss_seq"):
    if method not in METHOD_NAMES:
        raise ValueError(
            f"Неизвестный метод '{method}'. Допустимы: {', '.join(METHOD_NAMES.keys())}"
        )

    n, clean_a, clean_b = _validate_matrix_and_vector(a_mat, b_vec)
    aug_initial = _build_augmented(clean_a, clean_b)
    x_exact, det_val, cond_inf, norm_a_inf, norm_inv_inf = _compute_exact_and_conditioning(
        clean_a, clean_b
    )

    if method == "gauss_seq":
        after_forward, forward_steps, f_divs, f_muls = _forward_gauss_seq(aug_initial, n)
        x_calc, backward_steps, b_divs = _backward_gauss_seq(after_forward, n)
        matrix_form_type = f"Верхняя треугольная с единичной диагональю (кроме ã{_sub(n)}{_sub(n)})"
    elif method == "gauss_opt":
        after_forward, forward_steps, f_divs, f_muls = _forward_gauss_opt(aug_initial, n)
        x_calc, backward_steps, b_divs = _backward_gauss_opt(after_forward, n)
        matrix_form_type = "Верхняя треугольная с неединичной диагональю"
    else:
        after_forward, forward_steps, f_divs, f_muls = _forward_gauss_jordan(aug_initial, n)
        x_calc, backward_steps, b_divs = _backward_gauss_jordan(after_forward, n)
        matrix_form_type = f"Диагональная матрица Ã = diag[ã₁₁, …, ã{_sub(n)}{_sub(n)}]"

    residuals = []
    for i in range(n):
        ax_i = sum(clean_a[i][j] * x_calc[j] for j in range(n))
        residuals.append(clean_b[i] - ax_i)

    max_residual = max(abs(r) for r in residuals)
    abs_errors = [abs(x_calc[i] - x_exact[i]) for i in range(n)]
    max_abs_err = max(abs_errors)

    return {
        "method": method,
        "method_name": METHOD_NAMES[method],
        "matrix_form_type": matrix_form_type,
        "n": n,
        "a": clean_a,
        "b": clean_b,
        "initial_augmented": aug_initial,
        "forward_augmented": after_forward,
        "forward_steps": forward_steps,
        "backward_steps": backward_steps,
        "x": x_calc,
        "x_exact": x_exact,
        "residuals": residuals,
        "max_residual": max_residual,
        "abs_errors": abs_errors,
        "max_abs_err": max_abs_err,
        "det": det_val,
        "cond_inf": cond_inf,
        "norm_a_inf": norm_a_inf,
        "norm_inv_inf": norm_inv_inf,
        "stats": {
            "forward_divisions": f_divs,
            "backward_divisions": b_divs,
            "total_divisions": f_divs + b_divs,
            "mul_sub_ops": f_muls,
        },
    }


def compare_all_slae_methods(a_mat, b_vec):
    items = []
    for m_key in ("gauss_seq", "gauss_opt", "gauss_jordan"):
        items.append(solve_slae(a_mat, b_vec, method=m_key))
    return {
        "n": items[0]["n"],
        "det": items[0]["det"],
        "cond_inf": items[0]["cond_inf"],
        "x_exact": items[0]["x_exact"],
        "items": items,
    }


def study_wilson_perturbations(a_mat=None, b_vec=None, method: str = "gauss_seq"):
    """
    Исследование чувствительности СЛАУ к возмущениям вектора B:
    Исследование влияния возмущений элементов столбца свободных членов B
    на величину корней СЛАУ (на величину Δb = 0.1; 0.01; 0.001).
    """
    default_a = [
        [5.0, 7.0, 6.0, 5.0],
        [7.0, 10.0, 8.0, 7.0],
        [6.0, 8.0, 10.0, 9.0],
        [5.0, 7.0, 9.0, 10.0],
    ]
    default_b = [23.0, 32.0, 33.0, 31.0]

    use_a = a_mat if a_mat is not None else default_a
    use_b = b_vec if b_vec is not None else default_b

    base_res = solve_slae(use_a, use_b, method=method)
    n = base_res["n"]
    x_base = base_res["x"]
    norm_b = max(abs(v) for v in use_b) or 1.0
    norm_x = max(abs(v) for v in x_base) or 1.0

    cases = [
        {
            "label": "Исходный контрольный пример (Δb = 0)",
            "delta": 0.0,
            "mode": "base",
            "b": use_b[:],
        },
    ]

    for delta in (0.1, 0.01, 0.001):
        b_first = use_b[:]
        b_first[0] = round(b_first[0] + delta, 6)
        cases.append({
            "label": f"Возмущение b₁ + {delta} (b₁ = {b_first[0]})",
            "delta": delta,
            "mode": "first_element",
            "b": b_first,
        })

    for delta in (0.1, 0.01, 0.001):
        b_alt = [
            round(use_b[idx] + (delta if idx % 2 == 0 else -delta), 6)
            for idx in range(n)
        ]
        cases.append({
            "label": f"Знакопеременное возмущение всех bᵢ на ±{delta}",
            "delta": delta,
            "mode": "alternating_all",
            "b": b_alt,
        })

    for delta in (0.1, 0.01, 0.001):
        b_plus = [round(use_b[idx] + delta, 6) for idx in range(n)]
        cases.append({
            "label": f"Прибавление +{delta} ко всем элементам B",
            "delta": delta,
            "mode": "uniform_all",
            "b": b_plus,
        })

    rows = []
    for c in cases:
        sol = solve_slae(use_a, c["b"], method=method)
        dx_vec = [sol["x"][i] - x_base[i] for i in range(n)]
        max_dx = max(abs(v) for v in dx_vec)
        rel_db = (c["delta"] / norm_b) * 100.0
        rel_dx = (max_dx / norm_x) * 100.0
        amplification = (rel_dx / rel_db) if rel_db > 1e-15 else 0.0

        rows.append({
            "label": c["label"],
            "delta": c["delta"],
            "mode": c["mode"],
            "b": c["b"],
            "x": sol["x"],
            "dx": dx_vec,
            "max_dx": max_dx,
            "rel_db_pct": rel_db,
            "rel_dx_pct": rel_dx,
            "amplification": amplification,
            "max_residual": sol["max_residual"],
        })

    return {
        "method": method,
        "method_name": METHOD_NAMES[method],
        "n": n,
        "a": use_a,
        "base_b": use_b,
        "base_x": x_base,
        "det": base_res["det"],
        "cond_inf": base_res["cond_inf"],
        "norm_a_inf": base_res["norm_a_inf"],
        "norm_inv_inf": base_res["norm_inv_inf"],
        "rows": rows,
    }
