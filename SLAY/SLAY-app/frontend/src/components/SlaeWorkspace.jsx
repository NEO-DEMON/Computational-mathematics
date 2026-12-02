import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  solveSlae,
  compareSlae,
  studySlaePerturbations,
  getStatusMeta,
  computeStatusMap,
  computeSummaryStats,
  exportRowsToCsv,
} from '../api';

const WILSON_A = [
  [5, 7, 6, 5],
  [7, 10, 8, 7],
  [6, 8, 10, 9],
  [5, 7, 9, 10],
];

const SLAE_PRESETS = [
  {
    id: 'wilson_base',
    shortLabel: 'Уилсон (Δb = 0)',
    label: 'Матрица Уилсона (Δb = 0)',
    desc: 'B = (23, 32, 33, 31)ᵀ → X = (1, 1, 1, 1)ᵀ',
    n: 4,
    a: WILSON_A,
    b: [23, 32, 33, 31],
  },
  {
    id: 'wilson_first_01',
    shortLabel: 'b₁ + 0.1 (23.1)',
    label: 'Возмущение Δb = 0.1 (b₁ = 23.1)',
    desc: 'B = (23.1, 32, 33, 31)ᵀ → x₁ = 7.8, x₂ = −3.1',
    n: 4,
    a: WILSON_A,
    b: [23.1, 32, 33, 31],
  },
  {
    id: 'wilson_first_001',
    shortLabel: 'b₁ + 0.01 (23.01)',
    label: 'Возмущение Δb = 0.01 (b₁ = 23.01)',
    desc: 'B = (23.01, 32, 33, 31)ᵀ → max |Δx| = 0.68',
    n: 4,
    a: WILSON_A,
    b: [23.01, 32, 33, 31],
  },
  {
    id: 'wilson_first_0001',
    shortLabel: 'b₁ + 0.001 (23.001)',
    label: 'Возмущение Δb = 0.001 (b₁ = 23.001)',
    desc: 'B = (23.001, 32, 33, 31)ᵀ → max |Δx| = 0.068',
    n: 4,
    a: WILSON_A,
    b: [23.001, 32, 33, 31],
  },
  {
    id: 'wilson_alt_01',
    shortLabel: 'Знакоперем. ±0.1',
    label: 'Знакопеременное возмущение Δb = ±0.1',
    desc: 'B = (23.1, 31.9, 33.1, 30.9)ᵀ → x₁ = 9.2, x₂ = −4.0',
    n: 4,
    a: WILSON_A,
    b: [23.1, 31.9, 33.1, 30.9],
  },
  {
    id: 'well_cond_3',
    shortLabel: 'СЛАУ 3×3 (cond = 3.7)',
    label: 'Хорошо обусловленная СЛАУ 3×3',
    desc: 'Диагональное преобладание, X = (1, 2, 3)ᵀ',
    n: 3,
    a: [
      [10, 2, 1],
      [1, 10, 2],
      [2, 1, 10],
    ],
    b: [17, 27, 34],
  },
];

const SLAE_METHODS = [
  {
    id: 'gauss_seq',
    name: 'Метод Гаусса (по столбцам)',
    badge: 'ãᵢᵢ = 1',
    desc: 'Схема единственного деления: ãᵢⱼ = aᵢⱼ / aᵢᵢ, ãₖⱼ = aₖⱼ − ãᵢⱼ·aₖᵢ',
  },
  {
    id: 'gauss_opt',
    name: 'Оптимальное исключение Гаусса',
    badge: 'ãᵢᵢ ≠ 1',
    desc: 'Без деления ведущей строки: ãₖᵢ = aₖᵢ / aᵢᵢ, ãₖⱼ = aₖⱼ − ãₖᵢ·aᵢⱼ',
  },
  {
    id: 'gauss_jordan',
    name: 'Метод Гаусса — Жордана',
    badge: 'diag[ãᵢᵢ]',
    desc: 'Приведение к диагональной матрице (k ≠ i), xᵢ = ãᵢ,ₙ₊₁ / ãᵢᵢ',
  },
];

const SUB_DIGITS = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];
const toSub = (n) =>
  String(n)
    .split('')
    .map((d) => SUB_DIGITS[Number(d)] ?? d)
    .join('');

export default function SlaeWorkspace({ slaeMethod, setSlaeMethod }) {
  const [dim, setDim] = useState(4);
  const [matrixA, setMatrixA] = useState(WILSON_A.map((r) => [...r]));
  const [vectorB, setVectorB] = useState([23, 32, 33, 31]);

  const [currentSolution, setCurrentSolution] = useState(null);
  const [perturbationData, setPerturbationData] = useState(null);
  const [perturbationFilter, setPerturbationFilter] = useState('first_element'); // 'first_element' | 'alternating_all' | 'uniform_all' | 'all'
  const [stageTab, setStageTab] = useState('all'); // 'all' | 'initial' | 'forward' | 'backward' | 'steps'
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [isStagesExpanded, setIsStagesExpanded] = useState(false);
  const [isPerturbExpanded, setIsPerturbExpanded] = useState(false);
  const [isJournalExpanded, setIsJournalExpanded] = useState(false);

  useEffect(() => {
    if (!isStagesExpanded && !isPerturbExpanded && !isJournalExpanded) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsStagesExpanded(false);
        setIsPerturbExpanded(false);
        setIsJournalExpanded(false);
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isStagesExpanded, isPerturbExpanded, isJournalExpanded]);

  const handleChangeDimension = (newN) => {
    setDim(newN);
    const nextA = Array.from({ length: newN }, (_, i) =>
      Array.from({ length: newN }, (__, j) => {
        if (i < matrixA.length && j < matrixA[0].length) return matrixA[i][j];
        return i === j ? 10 : 1;
      })
    );
    const nextB = Array.from({ length: newN }, (_, i) =>
      i < vectorB.length ? vectorB[i] : 15
    );
    setMatrixA(nextA);
    setVectorB(nextB);
    handleSolve(slaeMethod, nextA, nextB, false);
  };

  const handleCellAChange = (rIdx, cIdx, val) => {
    setMatrixA((prev) =>
      prev.map((row, i) => (i === rIdx ? row.map((cell, j) => (j === cIdx ? val : cell)) : row))
    );
  };

  const handleCellBChange = (rIdx, val) => {
    setVectorB((prev) => prev.map((v, i) => (i === rIdx ? val : v)));
  };

  const isPresetActive = (p) => {
    if (dim !== p.n) return false;
    for (let i = 0; i < p.n; i++) {
      if (Number(vectorB[i]) !== Number(p.b[i])) return false;
      for (let j = 0; j < p.n; j++) {
        if (Number(matrixA[i][j]) !== Number(p.a[i][j])) return false;
      }
    }
    return true;
  };

  const formatVecShort = (vec, digits = 4) =>
    `(${vec.map((v) => Number(v).toFixed(digits)).join('; ')})`;

  const formatKpiPrimaryRoot = (xVec) => {
    if (!xVec || xVec.length === 0) return '—';
    const first = Number(xVec[0]);
    const allSame = xVec.every((v) => Math.abs(Number(v) - first) < 1e-7);
    if (allSame) {
      return `xᵢ = ${first.toFixed(6)}`;
    }
    return `x₁ = ${first.toFixed(5)}`;
  };

  const buildHistoryRow = (data) => ({
    id: Date.now() + Math.random(),
    methodName: data.method_name,
    dimLabel: `${data.n}×${data.n} • ${data.matrix_form_type}`,
    bLabel: `B = ${formatVecShort(data.b, 3)}`,
    xLabel: `X = ${formatVecShort(data.x, 5)}`,
    exactLabel: `X* = ${formatVecShort(data.x_exact, 4)}`,
    residualStr: data.max_residual.toExponential(3),
    absErr: data.max_abs_err.toExponential(3),
    rawAbsErr: data.max_abs_err + data.max_residual,
    divInfo: `${data.stats.forward_divisions} + ${data.stats.backward_divisions} = ${data.stats.total_divisions} дел.`,
  });

  const handleSolve = async (
    overrideMethod = null,
    overrideA = null,
    overrideB = null,
    recordHistory = true
  ) => {
    const activeMethod = overrideMethod || slaeMethod;
    const useA = overrideA || matrixA;
    const useB = overrideB || vectorB;
    setLoading(true);
    setError(null);
    try {
      const data = await solveSlae({ a: useA, b: useB, method: activeMethod });
      setCurrentSolution(data);
      if (recordHistory) {
        setHistory((prev) => [buildHistoryRow(data), ...prev]);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCompareAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await compareSlae({ a: matrixA, b: vectorB });
      const activeItem =
        data.items.find((item) => item.method === slaeMethod) || data.items[0];
      setCurrentSolution(activeItem);
      const rows = data.items.map((item, idx) => ({
        ...buildHistoryRow(item),
        id: Date.now() + idx + Math.random(),
      }));
      setHistory((prev) => [...rows, ...prev]);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRunPerturbationStudy = async (
    overrideA = null,
    overrideB = null,
    overrideMethod = null
  ) => {
    setLoading(true);
    setError(null);
    try {
      const data = await studySlaePerturbations({
        a: overrideA || WILSON_A,
        b: overrideB || [23, 32, 33, 31],
        method: overrideMethod || slaeMethod,
      });
      setPerturbationData(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        handleSolve(slaeMethod, null, null, false);
        handleRunPerturbationStudy(WILSON_A, [23, 32, 33, 31], slaeMethod);
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slaeMethod]);

  const applyPreset = (p) => {
    setDim(p.n);
    const nextA = p.a.map((r) => [...r]);
    const nextB = [...p.b];
    setMatrixA(nextA);
    setVectorB(nextB);
    handleSolve(slaeMethod, nextA, nextB, false);
  };

  const historyStatusMap = React.useMemo(
    () =>
      computeStatusMap(
        history,
        (r) => `${r.dimLabel.slice(0, 3)}|${r.bLabel}`,
        (r) => {
          const err = Number(r.rawAbsErr) || 0;
          return err < 1e-10 ? 'best' : err < 1e-5 ? 'medium' : 'worst';
        }
      ),
    [history]
  );

  const summaryStats = React.useMemo(
    () => computeSummaryStats(history, historyStatusMap),
    [history, historyStatusMap]
  );

  const handleExportCSV = () => {
    if (history.length === 0) return;
    const headers = [
      'Оценка',
      'Метод Гаусса',
      'Размерность и форма',
      'Столбец B',
      'Решение X',
      'Точное X*',
      'Операции деления',
      'Макс. невязка ||r||',
      'Погрешность max |Δx|',
    ];
    const rows = history.map((r) => {
      const meta = getStatusMeta(historyStatusMap[r.id]);
      return [
        `"${meta.label}"`,
        `"${r.methodName}"`,
        `"${r.dimLabel}"`,
        `"${r.bLabel}"`,
        `"${r.xLabel}"`,
        `"${r.exactLabel}"`,
        `"${r.divInfo}"`,
        r.residualStr,
        r.absErr,
      ];
    });
    exportRowsToCsv('slae_gauss_calculations', headers, rows);
  };

  const handleExportPerturbCSV = () => {
    if (!perturbationData || !perturbationData.rows) return;
    const headers = [
      'Вариант столбца B',
      'Столбец B',
      'x1',
      'x2',
      'x3',
      'x4',
      'Макс. |Δx|',
      'Отн. δB (%)',
      'Отн. δX (%)',
      'Усиление δX/δB',
    ];
    const rows = perturbationData.rows.map((r) => [
      `"${r.label}"`,
      `"(${r.b.join('; ')})"`,
      ...(r.x || []).map((v) => Number(v).toFixed(6)),
      r.max_dx.toFixed(6),
      `${r.rel_db_pct.toFixed(4)}%`,
      `${r.rel_dx_pct.toFixed(2)}%`,
      r.mode === 'base' ? '—' : `x${r.amplification.toFixed(1)}`,
    ]);
    exportRowsToCsv('slae_wilson_perturbations', headers, rows);
  };

  // Отрисовка расширенной матрицы (A | B) для этапов 1 и 2
  const renderAugmentedMatrixTable = (augMatrix, isForwardResult = false) => {
    if (!augMatrix || augMatrix.length === 0) return null;
    const nRows = augMatrix.length;
    return (
      <div className="overflow-x-auto apple-scroll">
        <table className="w-full text-xs sm:text-sm font-mono border-collapse tabular-nums">
          <thead>
            <tr
              className="border-b text-xs"
              style={{
                borderColor: 'var(--apple-border)',
                color: 'var(--apple-text-secondary)',
              }}
            >
              <th className="px-3 py-2 text-left whitespace-nowrap">Строка</th>
              {Array.from({ length: nRows }, (_, j) => (
                <th key={j} className="px-3 py-2 text-right whitespace-nowrap">
                  {isForwardResult ? `ãᵢ,${toSub(j + 1)}` : `aᵢ,${toSub(j + 1)}`} (x
                  <sub>{j + 1}</sub>)
                </th>
              ))}
              <th
                className="px-3.5 py-2 text-right border-l whitespace-nowrap"
                style={{
                  borderColor: 'var(--apple-border-strong)',
                  color: 'var(--apple-blue)',
                }}
              >
                {isForwardResult
                  ? `ãᵢ,${toSub(nRows + 1)} (B̃)`
                  : `aᵢ,${toSub(nRows + 1)} (B)`}
              </th>
            </tr>
          </thead>
          <tbody>
            {augMatrix.map((row, i) => (
              <tr
                key={i}
                className="border-b last:border-b-0"
                style={{ borderColor: 'var(--apple-border)' }}
              >
                <td
                  className="px-3 py-2 font-medium whitespace-nowrap"
                  style={{ color: 'var(--apple-text-secondary)' }}
                >
                  i = {i + 1}
                </td>
                {row.slice(0, nRows).map((val, j) => {
                  const isDiag = i === j;
                  const isZeroed =
                    isForwardResult &&
                    ((currentSolution?.method === 'gauss_jordan' && i !== j) ||
                      (currentSolution?.method !== 'gauss_jordan' && i > j));
                  return (
                    <td
                      key={j}
                      className={`px-3 py-2 text-right whitespace-nowrap ${
                        isDiag ? 'font-bold' : ''
                      }`}
                      style={{
                        color: isDiag
                          ? 'var(--apple-blue)'
                          : isZeroed
                          ? 'var(--apple-text-tertiary)'
                          : 'var(--apple-text)',
                        backgroundColor:
                          isForwardResult && isDiag ? 'var(--apple-blue-tint)' : 'transparent',
                      }}
                    >
                      {Math.abs(val) < 1e-13 ? '0.000000' : Number(val).toFixed(6)}
                    </td>
                  );
                })}
                <td
                  className="px-3.5 py-2 text-right font-semibold whitespace-nowrap border-l"
                  style={{
                    borderColor: 'var(--apple-border-strong)',
                    color: 'var(--apple-blue)',
                  }}
                >
                  {Number(row[nRows]).toFixed(6)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderStagesContent = (inModal = false) => {
    if (!currentSolution) {
      return (
        <div
          className="h-[30rem] flex items-center justify-center text-sm"
          style={{ color: 'var(--apple-text-secondary)' }}
        >
          Выполняется решение системы линейных алгебраических уравнений...
        </div>
      );
    }

    const activeView = inModal ? 'all' : stageTab;

    return (
      <div
        className={`space-y-4 overflow-y-auto apple-scroll ${
          inModal ? 'p-5 sm:p-7 flex-1' : 'h-[30rem] pr-1'
        }`}
      >
        {/* 1) Исходные данные (A | B) */}
        {(activeView === 'all' || activeView === 'initial') && (
          <div className="apple-well rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span
                  className="text-xs font-mono uppercase tracking-wider font-semibold"
                  style={{ color: 'var(--apple-blue)' }}
                >
                  Исходные данные
                </span>
                <h4 className="text-sm sm:text-base font-semibold mt-0.5">
                  1) Расширенная матрица системы (A | B)
                </h4>
              </div>
              <span
                className="text-xs font-mono px-2.5 py-1 rounded-lg"
                style={{
                  backgroundColor: 'var(--apple-card)',
                  color: 'var(--apple-text-secondary)',
                }}
              >
                Размерность: {currentSolution.n}×{currentSolution.n + 1} • det(A) ={' '}
                {currentSolution.det.toFixed(4)}
              </span>
            </div>
            {renderAugmentedMatrixTable(currentSolution.initial_augmented, false)}
          </div>
        )}

        {/* 2) Этап I — Прямой ход */}
        {(activeView === 'all' || activeView === 'forward' || activeView === 'steps') && (
          <div className="apple-well rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span
                  className="text-xs font-mono uppercase tracking-wider font-semibold"
                  style={{ color: 'var(--apple-blue)' }}
                >
                  I этап • Прямой ход
                </span>
                <h4 className="text-sm sm:text-base font-semibold mt-0.5">
                  2) Результат прямого хода (Ã | B̃) — {currentSolution.matrix_form_type}
                </h4>
              </div>
              <span
                className="text-xs font-mono px-2.5 py-1 rounded-lg"
                style={{
                  backgroundColor: 'var(--apple-card)',
                  color: 'var(--apple-text-secondary)',
                }}
              >
                Делений на I этапе: {currentSolution.stats.forward_divisions}
              </span>
            </div>

            {renderAugmentedMatrixTable(currentSolution.forward_augmented, true)}

            {(inModal || activeView === 'steps' || activeView === 'forward') && (
              <div
                className="pt-3 border-t space-y-3"
                style={{ borderColor: 'var(--apple-border)' }}
              >
                <div
                  className="text-xs font-semibold"
                  style={{ color: 'var(--apple-text-secondary)' }}
                >
                  Пошаговый протокол прямого хода по столбцам (i = 1..
                  {currentSolution.forward_steps.length}):
                </div>
                {currentSolution.forward_steps.map((st) => (
                  <div
                    key={st.step}
                    className="p-3.5 rounded-xl border space-y-2"
                    style={{
                      borderColor: 'var(--apple-border)',
                      backgroundColor: 'var(--apple-card)',
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold" style={{ color: 'var(--apple-blue)' }}>
                        {st.action}
                      </span>
                      <span className="font-mono" style={{ color: 'var(--apple-text-secondary)' }}>
                        Коэффициенты:{' '}
                        {st.multipliers
                          .map((m) => `${m.label || `стр. ${m.row}`} = ${m.factor.toFixed(4)}`)
                          .join(' | ')}
                      </span>
                    </div>
                    {renderAugmentedMatrixTable(st.matrix, true)}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 3) Этап II — Обратный ход */}
        {(activeView === 'all' || activeView === 'backward') && (
          <div className="apple-well rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span
                  className="text-xs font-mono uppercase tracking-wider font-semibold"
                  style={{ color: 'var(--apple-blue)' }}
                >
                  II этап • Обратный ход
                </span>
                <h4 className="text-sm sm:text-base font-semibold mt-0.5">
                  3) Результат обратного хода: корни системы X и проверка невязки R = B − A·X
                </h4>
              </div>
              <span
                className="text-xs font-mono px-2.5 py-1 rounded-lg"
                style={{
                  backgroundColor: 'var(--apple-card)',
                  color: 'var(--apple-text-secondary)',
                }}
              >
                Делений на II этапе: {currentSolution.stats.backward_divisions} (всего:{' '}
                {currentSolution.stats.total_divisions})
              </span>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {/* Формулы обратного хода по шагам */}
              <div
                className="p-3.5 rounded-xl border space-y-1.5 text-xs font-mono"
                style={{
                  borderColor: 'var(--apple-border)',
                  backgroundColor: 'var(--apple-card)',
                }}
              >
                <div
                  className="font-sans font-semibold mb-1"
                  style={{ color: 'var(--apple-text-secondary)' }}
                >
                  Порядок вычисления корней на этапе обратного хода:
                </div>
                {currentSolution.backward_steps.map((bs, idx) => (
                  <div
                    key={idx}
                    className="py-1 border-b last:border-b-0 flex items-center justify-between gap-2"
                    style={{ borderColor: 'var(--apple-border)' }}
                  >
                    <span className="truncate" title={bs.formula}>
                      {bs.formula}
                    </span>
                    <span className="font-bold shrink-0" style={{ color: 'var(--apple-blue)' }}>
                      = {bs.value.toFixed(6)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Итоговая таблица корней и невязок */}
              <div
                className="p-3.5 rounded-xl border overflow-x-auto"
                style={{
                  borderColor: 'var(--apple-border)',
                  backgroundColor: 'var(--apple-card)',
                }}
              >
                <table className="w-full text-xs font-mono border-collapse tabular-nums">
                  <thead>
                    <tr
                      className="border-b"
                      style={{
                        borderColor: 'var(--apple-border)',
                        color: 'var(--apple-text-secondary)',
                      }}
                    >
                      <th className="py-1.5 px-2 text-left">Корень</th>
                      <th className="py-1.5 px-2 text-right">Численное xᵢ</th>
                      <th className="py-1.5 px-2 text-right">Точное SymPy xᵢ*</th>
                      <th className="py-1.5 px-2 text-right">|xᵢ − xᵢ*|</th>
                      <th className="py-1.5 px-2 text-right">Невязка rᵢ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentSolution.x.map((xVal, i) => (
                      <tr
                        key={i}
                        className="border-b last:border-b-0"
                        style={{ borderColor: 'var(--apple-border)' }}
                      >
                        <td className="py-1.5 px-2 font-semibold">
                          x<sub>{i + 1}</sub>
                        </td>
                        <td
                          className="py-1.5 px-2 text-right font-bold"
                          style={{ color: 'var(--apple-blue)' }}
                        >
                          {xVal.toFixed(6)}
                        </td>
                        <td className="py-1.5 px-2 text-right">
                          {currentSolution.x_exact[i].toFixed(6)}
                        </td>
                        <td
                          className="py-1.5 px-2 text-right"
                          style={{ color: 'var(--apple-text-secondary)' }}
                        >
                          {currentSolution.abs_errors[i].toExponential(2)}
                        </td>
                        <td
                          className="py-1.5 px-2 text-right"
                          style={{ color: 'var(--apple-text-secondary)' }}
                        >
                          {Math.abs(currentSolution.residuals[i]).toExponential(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const filteredPerturbRows = React.useMemo(() => {
    if (!perturbationData || !perturbationData.rows) return [];
    if (perturbationFilter === 'all') return perturbationData.rows;
    return perturbationData.rows.filter(
      (r) => r.mode === 'base' || r.mode === perturbationFilter
    );
  }, [perturbationData, perturbationFilter]);

  const renderPerturbationTable = (inModal = false) => {
    if (!perturbationData) {
      return (
        <div
          className="h-60 flex items-center justify-center text-sm"
          style={{ color: 'var(--apple-text-secondary)' }}
        >
          Выполняется расчёт таблицы возмущений...
        </div>
      );
    }
    return (
      <div
        className={`overflow-x-auto overflow-y-auto apple-scroll ${
          inModal ? 'flex-1' : 'h-60'
        }`}
      >
        <table className="w-full min-w-[54rem] text-xs font-mono text-left border-collapse tabular-nums">
          <thead
            className="sticky top-0 z-10 border-b"
            style={{
              backgroundColor: 'var(--apple-kpi-bg)',
              borderColor: 'var(--apple-border)',
              color: 'var(--apple-text-secondary)',
            }}
          >
            <tr>
              <th className="px-4 py-3 whitespace-nowrap">Вариант столбца B</th>
              <th className="px-3 py-3 whitespace-nowrap">Столбец B</th>
              <th className="px-3 py-3 whitespace-nowrap">x₁</th>
              <th className="px-3 py-3 whitespace-nowrap">x₂</th>
              <th className="px-3 py-3 whitespace-nowrap">x₃</th>
              <th className="px-3 py-3 whitespace-nowrap">x₄</th>
              <th className="px-3 py-3 whitespace-nowrap">Макс. |Δxᵢ|</th>
              <th className="px-3 py-3 whitespace-nowrap">Отн. δB (%)</th>
              <th className="px-3 py-3 whitespace-nowrap">Отн. δX (%)</th>
              <th className="px-3 py-3 whitespace-nowrap">Усиление δX/δB</th>
            </tr>
          </thead>
          <tbody>
            {filteredPerturbRows.map((row, idx) => {
              const isBase = row.mode === 'base';
              return (
                <tr
                  key={idx}
                  className="border-b last:border-b-0 transition-colors"
                  style={{
                    borderColor: 'var(--apple-border)',
                    backgroundColor: isBase ? 'var(--apple-blue-tint)' : 'transparent',
                  }}
                >
                  <td className="px-4 py-2.5 font-sans font-medium whitespace-nowrap">
                    {row.label}
                  </td>
                  <td
                    className="px-3 py-2.5 whitespace-nowrap"
                    style={{ color: 'var(--apple-text-secondary)' }}
                  >
                    ({row.b.join('; ')})
                  </td>
                  {row.x.map((xv, i) => (
                    <td
                      key={i}
                      className="px-3 py-2.5 font-semibold whitespace-nowrap"
                      style={{
                        color: isBase
                          ? 'var(--apple-blue)'
                          : Math.abs(xv - 1) > 0.5
                          ? 'var(--apple-red)'
                          : 'var(--apple-text)',
                      }}
                    >
                      {xv.toFixed(4)}
                    </td>
                  ))}
                  <td className="px-3 py-2.5 font-semibold whitespace-nowrap">
                    {isBase ? '0.0000' : row.max_dx.toFixed(4)}
                  </td>
                  <td
                    className="px-3 py-2.5 whitespace-nowrap"
                    style={{ color: 'var(--apple-text-secondary)' }}
                  >
                    {isBase ? '0.000%' : `${row.rel_db_pct.toFixed(4)}%`}
                  </td>
                  <td
                    className="px-3 py-2.5 font-semibold whitespace-nowrap"
                    style={{
                      color: isBase
                        ? 'var(--apple-blue)'
                        : row.rel_dx_pct > 50
                        ? 'var(--apple-red)'
                        : 'var(--apple-amber)',
                    }}
                  >
                    {isBase ? '0.000%' : `${row.rel_dx_pct.toFixed(2)}%`}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {isBase ? '—' : `×${row.amplification.toFixed(1)}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const renderJournalTable = (inModal = false) => (
    <div
      className={`overflow-x-auto overflow-y-auto apple-scroll ${
        inModal ? 'flex-1' : 'h-72 rounded-b-2xl'
      }`}
    >
      <table className="w-full min-w-[54rem] text-sm text-left border-collapse">
        <thead
          className="text-xs font-medium border-b sticky top-0 z-10"
          style={{
            backgroundColor: 'var(--apple-kpi-bg)',
            borderColor: 'var(--apple-border)',
            color: 'var(--apple-text-secondary)',
          }}
        >
          <tr>
            <th className="px-5 py-3.5 whitespace-nowrap">Метод Гаусса</th>
            <th className="px-4 py-3.5 whitespace-nowrap">Оценка</th>
            <th className="px-4 py-3.5 whitespace-nowrap">Правая часть B</th>
            <th className="px-4 py-3.5 whitespace-nowrap">Численное решение X</th>
            <th className="px-4 py-3.5 whitespace-nowrap">Операции деления</th>
            <th className="px-4 py-3.5 whitespace-nowrap">Макс. невязка ‖r‖</th>
            <th className="px-4 py-3.5 whitespace-nowrap">Макс. |Δx|</th>
            <th className="px-4 py-3.5 w-10 whitespace-nowrap"></th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {history.map((hRow) => {
            const meta = getStatusMeta(historyStatusMap[hRow.id]);
            return (
              <tr
                key={hRow.id}
                className="border-b last:border-b-0 transition-colors"
                style={{
                  borderColor: 'var(--apple-border)',
                  backgroundColor: meta.rowBg,
                }}
              >
                <td className="px-5 py-3.5 whitespace-nowrap">
                  <div className="font-medium whitespace-nowrap">{hRow.methodName}</div>
                  <div
                    className="text-xs mt-0.5 whitespace-nowrap"
                    style={{ color: 'var(--apple-text-secondary)' }}
                  >
                    {hRow.dimLabel}
                  </div>
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap">
                  <span
                    className="inline-flex items-center justify-center min-w-[5.25rem] text-xs font-medium px-2.5 py-0.5 rounded-full whitespace-nowrap"
                    style={meta.badgeStyle}
                  >
                    {meta.label}
                  </span>
                </td>
                <td className="px-4 py-3.5 font-mono text-xs whitespace-nowrap">{hRow.bLabel}</td>
                <td
                  className="px-4 py-3.5 font-mono text-xs font-semibold whitespace-nowrap"
                  style={{ color: 'var(--apple-blue)' }}
                >
                  <div>{hRow.xLabel}</div>
                  <div
                    className="font-normal text-xs"
                    style={{ color: 'var(--apple-text-secondary)' }}
                  >
                    {hRow.exactLabel}
                  </div>
                </td>
                <td
                  className="px-4 py-3.5 font-mono text-xs whitespace-nowrap"
                  style={{ color: 'var(--apple-text-secondary)' }}
                >
                  {hRow.divInfo}
                </td>
                <td className="px-4 py-3.5 font-mono text-xs whitespace-nowrap">
                  {hRow.residualStr}
                </td>
                <td className="px-4 py-3.5 font-mono text-xs whitespace-nowrap">
                  <span
                    className="px-2.5 py-1 rounded-lg font-medium inline-block whitespace-nowrap"
                    style={meta.badgeStyle}
                  >
                    {hRow.absErr}
                  </span>
                </td>
                <td className="px-4 py-3.5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() =>
                      setHistory((prev) => prev.filter((item) => item.id !== hRow.id))
                    }
                    title="Удалить строку"
                    className="px-1.5 py-0.5 rounded hover:opacity-75 cursor-pointer"
                    style={{ color: 'var(--apple-text-secondary)' }}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <main className="w-full flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
      {/* Левая панель управления СЛАУ (в едином ритме с Menu.jsx) */}
      <div className="lg:col-span-4 lg:sticky lg:top-6">
        <section className="apple-card rounded-2xl p-5 sm:p-6 space-y-5">
          {/* 1. Заголовок и выбор размерности */}
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold tracking-tight">Решение СЛАУ (A·X = B)</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--apple-text-secondary)' }}>
                Расширенная матрица и метод исключения
              </p>
            </div>
            <div className="apple-segmented flex items-center text-xs shrink-0">
              {[2, 3, 4, 5].map((nVal) => (
                <button
                  key={nVal}
                  type="button"
                  onClick={() => handleChangeDimension(nVal)}
                  className={`px-2 py-1 cursor-pointer font-mono ${
                    dim === nVal
                      ? 'apple-segmented-item apple-segmented-item-active'
                      : 'apple-segmented-item'
                  }`}
                >
                  {nVal}×{nVal}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Матричный редактор (A | B) фиксированной высоты против скачков при смене n */}
          <div className="apple-well rounded-2xl p-3.5 min-h-[14.75rem] flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-medium" style={{ color: 'var(--apple-text-secondary)' }}>
                Матрица коэффициентов A и столбец B
              </span>
              <span className="font-mono font-medium" style={{ color: 'var(--apple-blue)' }}>
                A ({dim}×{dim}) | B ({dim}×1)
              </span>
            </div>

            <div className="overflow-x-auto apple-scroll my-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr
                    className="text-[11px] font-mono"
                    style={{ color: 'var(--apple-text-secondary)' }}
                  >
                    {Array.from({ length: dim }, (_, j) => (
                      <th key={j} className="pb-1 px-1 text-center font-medium">
                        x<sub>{j + 1}</sub>
                      </th>
                    ))}
                    <th
                      className="pb-1 pl-2.5 pr-1 text-center font-semibold border-l"
                      style={{
                        borderColor: 'var(--apple-border-strong)',
                        color: 'var(--apple-blue)',
                      }}
                    >
                      B
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {matrixA.map((row, i) => (
                    <tr key={i}>
                      {row.map((val, j) => (
                        <td key={j} className="p-1">
                          <input
                            type="number"
                            step="any"
                            value={val}
                            onChange={(e) => handleCellAChange(i, j, e.target.value)}
                            className="w-full min-w-[3.1rem] apple-input px-2 py-1.5 text-xs font-mono text-center tabular-nums"
                          />
                        </td>
                      ))}
                      <td
                        className="p-1 pl-2.5 border-l"
                        style={{ borderColor: 'var(--apple-border-strong)' }}
                      >
                        <input
                          type="number"
                          step="any"
                          value={vectorB[i] ?? 0}
                          onChange={(e) => handleCellBChange(i, e.target.value)}
                          className="w-full min-w-[3.6rem] apple-input px-2 py-1.5 text-xs font-mono text-center font-semibold tabular-nums"
                          style={{ color: 'var(--apple-blue)' }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 3. Компактная 2-колоночная сетка контрольных примеров */}
          <div>
            <label
              className="block text-xs font-medium mb-2"
              style={{ color: 'var(--apple-text-secondary)' }}
            >
              Контрольные примеры
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {SLAE_PRESETS.map((p) => {
                const active = isPresetActive(p);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p)}
                    title={`${p.label}: ${p.desc}`}
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--apple-blue-tint)',
                            borderColor: 'var(--apple-blue)',
                            color: 'var(--apple-blue)',
                          }
                        : {
                            backgroundColor: 'var(--apple-well)',
                            borderColor: 'var(--apple-border)',
                            color: 'var(--apple-text-secondary)',
                          }
                    }
                    className="px-2.5 py-2 rounded-xl text-xs font-mono truncate transition-colors cursor-pointer border font-medium text-left hover:opacity-90"
                  >
                    {p.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Выбор модификации метода Гаусса */}
          <div>
            <label
              className="block text-xs font-medium mb-2"
              style={{ color: 'var(--apple-text-secondary)' }}
            >
              Численный метод
            </label>
            <div className="grid grid-cols-1 gap-2">
              {SLAE_METHODS.map((m) => {
                const active = slaeMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSlaeMethod(m.id)}
                    style={{
                      backgroundColor: active ? 'var(--apple-blue-tint)' : 'var(--apple-well)',
                      borderColor: active ? 'var(--apple-blue)' : 'var(--apple-border)',
                    }}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div
                        className="text-xs sm:text-sm font-medium truncate"
                        style={{ color: active ? 'var(--apple-blue)' : 'var(--apple-text)' }}
                      >
                        {m.name}
                      </div>
                      <div
                        className="text-xs font-mono truncate mt-0.5"
                        style={{ color: 'var(--apple-text-secondary)' }}
                      >
                        {m.desc}
                      </div>
                    </div>
                    <span
                      className="text-xs font-mono px-2 py-0.5 rounded-md shrink-0 font-semibold"
                      style={{
                        backgroundColor: active
                          ? 'var(--apple-blue)'
                          : 'var(--apple-segmented-bg)',
                        color: active ? '#ffffff' : 'var(--apple-text-secondary)',
                      }}
                    >
                      {m.badge}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Постоянный блок статуса фиксированной высоты */}
          <div
            className={`h-11 px-3.5 rounded-xl text-xs flex items-center gap-2 border overflow-hidden ${
              error ? 'bg-red-500/10 border-red-500/25 text-red-500' : ''
            }`}
            style={
              error
                ? undefined
                : {
                    backgroundColor: 'var(--apple-well)',
                    borderColor: 'var(--apple-border)',
                    color: 'var(--apple-text-secondary)',
                  }
            }
            title={error || ''}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: error ? '#ef4444' : 'var(--apple-green)',
              }}
            />
            <span className="truncate">
              {error
                ? error
                : `Готово к расчёту • ${
                    SLAE_METHODS.find((m) => m.id === slaeMethod)?.name
                  }`}
            </span>
          </div>

          {/* 6. Кнопки действий */}
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => handleSolve()}
              disabled={loading}
              className="w-full apple-btn-primary py-2.5 px-4 text-sm cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Вычисление...' : 'Решить СЛАУ (Прямой + Обратный ход)'}
            </button>
            <button
              type="button"
              onClick={handleCompareAll}
              disabled={loading}
              className="w-full apple-btn-secondary py-2.5 px-4 text-xs sm:text-sm cursor-pointer disabled:opacity-50"
            >
              Сравнить все методы (3 в 1)
            </button>
            <button
              type="button"
              onClick={() => handleRunPerturbationStudy(matrixA, vectorB, slaeMethod)}
              disabled={loading}
              className="w-full apple-btn-secondary py-2.5 px-4 text-xs sm:text-sm cursor-pointer disabled:opacity-50"
            >
              Исследовать возмущения столбца B
            </button>
          </div>
        </section>
      </div>

      {/* Правая область: 4 KPI, 3 этапа распечатки, Таблица возмущений и Журнал */}
      <div className="lg:col-span-8 space-y-5 sm:space-y-6 min-w-0">
        {/* 4 карточки KPI с единым размером шрифта text-xl sm:text-2xl */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
          {/* 1. Вектор решения X */}
          <div className="apple-kpi-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span
                className="text-xs sm:text-sm font-medium leading-tight min-w-0 whitespace-nowrap"
                style={{ color: 'var(--apple-text-secondary)' }}
              >
                Корни системы
              </span>
              <span
                className="apple-squircle-icon w-8 h-8 flex items-center justify-center text-sm font-serif italic shrink-0"
                style={{
                  background: 'linear-gradient(180deg, #38a1ff 0%, #0071e3 100%)',
                }}
              >
                X
              </span>
            </div>
            <div className="mt-3.5">
              <div
                className="text-xl sm:text-2xl font-mono font-semibold tabular-nums tracking-tight truncate"
                style={{ color: 'var(--apple-blue)' }}
                title={currentSolution ? formatVecShort(currentSolution.x, 6) : ''}
              >
                {currentSolution ? formatKpiPrimaryRoot(currentSolution.x) : '—'}
              </div>
              <div
                className="text-xs sm:text-sm font-mono mt-1 truncate"
                style={{ color: 'var(--apple-text-secondary)' }}
                title={currentSolution ? `X = ${formatVecShort(currentSolution.x, 4)}` : ''}
              >
                {currentSolution
                  ? `X = ${formatVecShort(currentSolution.x, 2)}`
                  : 'Выберите параметры'}
              </div>
            </div>
          </div>

          {/* 2. Обусловленность cond(A) и det(A) */}
          <div className="apple-kpi-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span
                className="text-xs sm:text-sm font-medium leading-tight min-w-0 whitespace-nowrap"
                style={{ color: 'var(--apple-text-secondary)' }}
              >
                Обусловленность
              </span>
              <span
                className="apple-squircle-icon w-8 h-8 flex items-center justify-center text-xs font-mono font-semibold shrink-0"
                style={{
                  background: 'linear-gradient(180deg, #a970ff 0%, #7d3aed 100%)',
                }}
              >
                κ
              </span>
            </div>
            <div className="mt-3.5">
              <div className="text-xl sm:text-2xl font-mono font-semibold tabular-nums tracking-tight truncate">
                {currentSolution ? `cond = ${currentSolution.cond_inf.toFixed(0)}` : '—'}
              </div>
              <div
                className="text-xs sm:text-sm font-mono mt-1 truncate"
                style={{ color: 'var(--apple-text-secondary)' }}
              >
                {currentSolution
                  ? `det(A) = ${currentSolution.det.toFixed(2)} (${
                      currentSolution.cond_inf > 500 ? 'плохо обусл.' : 'хорошо обусл.'
                    })`
                  : 'Определитель и норма'}
              </div>
            </div>
          </div>

          {/* 3. Максимальная невязка ||B - A*X|| */}
          <div className="apple-kpi-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span
                className="text-xs sm:text-sm font-medium leading-tight min-w-0 whitespace-nowrap"
                style={{ color: 'var(--apple-text-secondary)' }}
              >
                Невязка ‖r‖
              </span>
              <span
                className="apple-squircle-icon w-8 h-8 flex items-center justify-center text-xs font-mono font-semibold shrink-0"
                style={{
                  background: 'linear-gradient(180deg, #34d058 0%, #248a3d 100%)',
                }}
              >
                Δ
              </span>
            </div>
            <div className="mt-3.5">
              <div className="text-xl sm:text-2xl font-mono font-semibold tabular-nums tracking-tight truncate">
                {currentSolution ? currentSolution.max_residual.toExponential(3) : '—'}
              </div>
              <div
                className="text-xs sm:text-sm font-mono mt-1 truncate"
                style={{ color: 'var(--apple-text-secondary)' }}
              >
                {currentSolution
                  ? `|X − X*| = ${currentSolution.max_abs_err.toExponential(3)}`
                  : 'r = B − A·X'}
              </div>
            </div>
          </div>

          {/* 4. Число операций деления (I этап + II этап) */}
          <div className="apple-kpi-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span
                className="text-xs sm:text-sm font-medium leading-tight min-w-0 whitespace-nowrap"
                style={{ color: 'var(--apple-text-secondary)' }}
              >
                Число делений
              </span>
              <span
                className="apple-squircle-icon w-8 h-8 flex items-center justify-center text-sm font-mono font-semibold shrink-0"
                style={{
                  background: 'linear-gradient(180deg, #ffab2e 0%, #ef8600 100%)',
                }}
              >
                ÷
              </span>
            </div>
            <div className="mt-3.5">
              <div className="text-xl sm:text-2xl font-mono font-semibold tabular-nums tracking-tight truncate">
                {currentSolution ? `${currentSolution.stats.total_divisions} дел.` : '—'}
              </div>
              <div
                className="text-xs sm:text-sm font-mono mt-1 truncate"
                style={{ color: 'var(--apple-text-secondary)' }}
              >
                {currentSolution
                  ? `I этап: ${currentSolution.stats.forward_divisions} • II этап: ${currentSolution.stats.backward_divisions}`
                  : 'Баланс прямого/обратного хода'}
              </div>
            </div>
          </div>
        </div>

        {/* Блок распечатки 3 этапов алгоритма с фиксированной высотой h-[30rem] */}
        <section className="apple-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-base font-semibold tracking-tight">
                Протокол выполнения алгоритма
              </h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--apple-text-secondary)' }}>
                1) Исходные данные (A | B) → 2) Прямой ход (Ã | B̃) → 3) Обратный ход (X)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="apple-segmented flex items-center text-xs">
                {[
                  { id: 'all', label: 'Все 3 этапа' },
                  { id: 'initial', label: '1. Исходные' },
                  { id: 'forward', label: '2. Прямой ход' },
                  { id: 'backward', label: '3. Обратный ход' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setStageTab(t.id)}
                    className={`px-2.5 py-1 cursor-pointer whitespace-nowrap ${
                      stageTab === t.id
                        ? 'apple-segmented-item apple-segmented-item-active'
                        : 'apple-segmented-item'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setIsStagesExpanded(true)}
                disabled={!currentSolution}
                className="apple-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-40"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path
                    d="M6 2.5H3.5a1 1 0 0 0-1 1V6M10 2.5h2.5a1 1 0 0 1 1 1V6M6 13.5H3.5a1 1 0 0 1-1-1V10M10 13.5h2.5a1 1 0 0 0 1-1V10"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>На весь экран</span>
              </button>
            </div>
          </div>

          {renderStagesContent(false)}
        </section>

        {/* Блок исследования возмущений столбца свободных членов B */}
        <section className="apple-card rounded-2xl overflow-hidden">
          <div
            className="px-5 sm:px-6 py-4 border-b flex flex-wrap items-center justify-between gap-3"
            style={{ borderColor: 'var(--apple-border)' }}
          >
            <div className="min-w-0">
              <h3 className="text-base font-semibold tracking-tight">
                Исследование возмущений столбца свободных членов B
              </h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--apple-text-secondary)' }}>
                Изменение элементов B на Δb = 0.1; 0.01; 0.001 и анализ чувствительности решения
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="apple-segmented flex items-center text-xs">
                {[
                  { id: 'first_element', label: 'b₁ + Δb (23.1...)' },
                  { id: 'alternating_all', label: 'Знакоперем. ±Δb' },
                  { id: 'uniform_all', label: 'Все +Δb' },
                  { id: 'all', label: 'Все (10)' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPerturbationFilter(tab.id)}
                    className={`px-2.5 py-1 cursor-pointer whitespace-nowrap ${
                      perturbationFilter === tab.id
                        ? 'apple-segmented-item apple-segmented-item-active'
                        : 'apple-segmented-item'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleExportPerturbCSV}
                disabled={!perturbationData}
                className="apple-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-40"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M8 2.5v7.5m0 0L5.25 7.25M8 10l2.75-2.75M3 12.5h10" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>CSV</span>
              </button>

              <button
                type="button"
                onClick={() => setIsPerturbExpanded(true)}
                disabled={!perturbationData}
                className="apple-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-40"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path
                    d="M6 2.5H3.5a1 1 0 0 0-1 1V6M10 2.5h2.5a1 1 0 0 1 1 1V6M6 13.5H3.5a1 1 0 0 1-1-1V10M10 13.5h2.5a1 1 0 0 0 1-1V10"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>На весь экран</span>
              </button>
            </div>
          </div>

          {renderPerturbationTable(false)}
        </section>

        {/* Журнал расчётов СЛАУ */}
        <section className="apple-card rounded-2xl overflow-hidden">
          <div
            className="px-5 sm:px-6 py-4 border-b flex flex-wrap items-center justify-between gap-3"
            style={{ borderColor: 'var(--apple-border)' }}
          >
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2.5">
                <h3 className="text-base font-semibold tracking-tight">Журнал расчётов СЛАУ</h3>
                <span
                  className="text-xs font-mono tabular-nums px-2.5 py-0.5 rounded-full font-medium"
                  style={{
                    backgroundColor: 'var(--apple-well)',
                    color: 'var(--apple-text-secondary)',
                  }}
                >
                  {history.length}
                </span>
              </div>

              <div
                className="hidden sm:flex items-center gap-3 text-xs pl-2 border-l"
                style={{
                  borderColor: 'var(--apple-border)',
                  color: 'var(--apple-text-secondary)',
                }}
              >
                <span className="flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--apple-blue)' }} />
                  Лучший
                </span>
                <span className="flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--apple-amber)' }} />
                  Средний
                </span>
                <span className="flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--apple-red)' }} />
                  Худший
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setIsJournalExpanded(true)}
                className="apple-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path
                    d="M6 2.5H3.5a1 1 0 0 0-1 1V6M10 2.5h2.5a1 1 0 0 1 1 1V6M6 13.5H3.5a1 1 0 0 1-1-1V10M10 13.5h2.5a1 1 0 0 0 1-1V10"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>На весь экран</span>
              </button>
              <button
                type="button"
                onClick={handleExportCSV}
                disabled={history.length === 0}
                className="apple-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M8 2.5v7.5m0 0L5.25 7.25M8 10l2.75-2.75M3 12.5h10" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => setHistory([])}
                disabled={history.length === 0}
                className="apple-btn-secondary px-3 py-1.5 text-xs cursor-pointer hover:text-red-500 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Очистить
              </button>
            </div>
          </div>

          <div
            className="px-5 sm:px-6 py-2.5 border-b flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 text-xs"
            style={{
              borderColor: 'var(--apple-border)',
              backgroundColor: 'var(--apple-well)',
            }}
          >
            <div className="flex items-center gap-2 whitespace-nowrap">
              <span style={{ color: 'var(--apple-text-secondary)' }}>Лучший результат:</span>
              <span className="font-semibold" style={{ color: 'var(--apple-blue)' }}>
                {summaryStats
                  ? `${summaryStats.bestRow.methodName} (${summaryStats.bestRow.divInfo})`
                  : '—'}
              </span>
            </div>
            <div className="flex items-center gap-2 whitespace-nowrap">
              <span style={{ color: 'var(--apple-text-secondary)' }}>Мин. погрешность |Δx|:</span>
              <span className="font-mono font-semibold">
                {summaryStats ? summaryStats.bestRow.absErr : '—'}
              </span>
            </div>
            <div className="flex items-center gap-2 whitespace-nowrap">
              <span style={{ color: 'var(--apple-text-secondary)' }}>Макс. погрешность |Δx|:</span>
              <span
                className="font-mono font-semibold"
                style={{
                  color: summaryStats ? 'var(--apple-red)' : 'var(--apple-text-secondary)',
                }}
              >
                {summaryStats
                  ? `${summaryStats.worstRow.absErr} (${summaryStats.worstRow.methodName})`
                  : '—'}
              </span>
            </div>
          </div>

          {history.length === 0 ? (
            <div
              className="h-72 px-6 flex flex-col items-center justify-center text-center"
              style={{ color: 'var(--apple-text-secondary)' }}
            >
              <p className="text-sm font-medium" style={{ color: 'var(--apple-text)' }}>
                Журнал расчётов СЛАУ пуст
              </p>
              <p className="text-xs mt-1">
                Нажмите «Решить СЛАУ» или «Сравнить все 3 метода», чтобы добавить результаты в журнал
              </p>
            </div>
          ) : (
            renderJournalTable(false)
          )}
        </section>
      </div>

      {/* Модальное окно: Протокол 3 этапов на весь экран */}
      {isStagesExpanded &&
        currentSolution &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 lg:p-10"
            style={{
              backgroundColor: 'rgba(0, 0, 0, 0.55)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsStagesExpanded(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              className="apple-kpi-card rounded-2xl w-full max-w-[1720px] max-h-[90vh] flex flex-col overflow-hidden"
            >
              <div
                className="px-5 sm:px-7 py-4 border-b flex items-center justify-between gap-3 shrink-0"
                style={{ borderColor: 'var(--apple-border)' }}
              >
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold tracking-tight truncate">
                    Протокол решения СЛАУ ({currentSolution.method_name})
                  </h2>
                  <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--apple-text-secondary)' }}>
                    Исходные данные → Прямой ход → Обратный ход • det(A) ={' '}
                    {currentSolution.det.toFixed(4)} • cond_∞(A) ={' '}
                    {currentSolution.cond_inf.toFixed(0)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsStagesExpanded(false)}
                  className="apple-btn-primary px-4 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer shrink-0 ml-auto"
                >
                  <span>Свернуть</span>
                  <span className="font-mono opacity-80">Esc</span>
                </button>
              </div>
              {renderStagesContent(true)}
            </div>
          </div>,
          document.body
        )}

      {/* Модальное окно: Таблица возмущений B на весь экран */}
      {isPerturbExpanded &&
        perturbationData &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 lg:p-10"
            style={{
              backgroundColor: 'rgba(0, 0, 0, 0.55)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsPerturbExpanded(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              className="apple-kpi-card rounded-2xl w-full max-w-[1720px] max-h-[90vh] flex flex-col overflow-hidden"
            >
              <div
                className="px-5 sm:px-7 py-4 border-b flex items-center justify-between gap-3 shrink-0"
                style={{ borderColor: 'var(--apple-border)' }}
              >
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold tracking-tight truncate">
                    Исследование возмущений столбца свободных членов B
                  </h2>
                  <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--apple-text-secondary)' }}>
                    Метод: {perturbationData.method_name} • det(A) ={' '}
                    {perturbationData.det.toFixed(4)} • cond_∞(A) ={' '}
                    {perturbationData.cond_inf.toFixed(0)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  <button
                    type="button"
                    onClick={handleExportPerturbCSV}
                    className="apple-btn-secondary px-3.5 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M8 2.5v7.5m0 0L5.25 7.25M8 10l2.75-2.75M3 12.5h10" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span>Скачать CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPerturbExpanded(false)}
                    className="apple-btn-primary px-4 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <span>Свернуть</span>
                    <span className="font-mono opacity-80">Esc</span>
                  </button>
                </div>
              </div>
              {renderPerturbationTable(true)}
            </div>
          </div>,
          document.body
        )}

      {/* Модальное окно: Журнал расчётов СЛАУ на весь экран */}
      {isJournalExpanded &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 lg:p-10"
            style={{
              backgroundColor: 'rgba(0, 0, 0, 0.55)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsJournalExpanded(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              className="apple-kpi-card rounded-2xl w-full max-w-[1720px] max-h-[90vh] flex flex-col overflow-hidden"
            >
              <div
                className="px-5 sm:px-7 py-4 border-b flex items-center justify-between gap-3 shrink-0"
                style={{ borderColor: 'var(--apple-border)' }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <h2 className="text-lg font-semibold tracking-tight truncate">
                      Журнал расчётов СЛАУ — детальный просмотр
                    </h2>
                    <span
                      className="text-xs font-mono tabular-nums px-2.5 py-0.5 rounded-full font-medium shrink-0"
                      style={{
                        backgroundColor: 'var(--apple-well)',
                        color: 'var(--apple-text-secondary)',
                      }}
                    >
                      Записей: {history.length}
                    </span>
                  </div>

                  <div
                    className="hidden xl:flex items-center gap-3 text-xs pl-3 border-l shrink-0"
                    style={{ borderColor: 'var(--apple-border)', color: 'var(--apple-text-secondary)' }}
                  >
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--apple-blue)' }} />
                      Лучший
                    </span>
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--apple-amber)' }} />
                      Средний
                    </span>
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--apple-red)' }} />
                      Худший
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  <button
                    type="button"
                    onClick={handleExportCSV}
                    disabled={history.length === 0}
                    className="apple-btn-secondary px-3.5 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-40"
                  >
                    <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M8 2.5v7.5m0 0L5.25 7.25M8 10l2.75-2.75M3 12.5h10" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span>Скачать CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistory([])}
                    disabled={history.length === 0}
                    className="apple-btn-secondary px-3.5 py-1.5 text-xs cursor-pointer whitespace-nowrap hover:text-red-500 disabled:opacity-40"
                  >
                    Очистить
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsJournalExpanded(false)}
                    className="apple-btn-primary px-4 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <span>Свернуть</span>
                    <span className="font-mono opacity-80">Esc</span>
                  </button>
                </div>
              </div>
              {history.length === 0 ? (
                <div
                  className="flex-1 px-6 py-16 flex items-center justify-center text-center text-sm"
                  style={{ color: 'var(--apple-text-secondary)' }}
                >
                  Журнал расчётов СЛАУ пуст.
                </div>
              ) : (
                renderJournalTable(true)
              )}
            </div>
          </div>,
          document.body
        )}
    </main>
  );
}
