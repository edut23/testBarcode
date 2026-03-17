
// PrintLabelModal  —  testes de impressão (PDF e SVG)

import React, { useEffect, useMemo, useRef, useState } from "react";
import { pdf, PDFViewer } from "@react-pdf/renderer";
import JsBarcode from "jsbarcode";
import { useReactToPrint } from "react-to-print";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";
import { Printer, Loader2 } from "lucide-react";
import { usePrintConfig } from "./UsePrintConfig";
import { EtiquetaDocument, type EtiquetaData, T as LABEL_TOKENS } from "./EtiquetaPdf";
import { generateBarcodeDataUrl } from "./Usebarcodedataurl";
import printJS from "print-js";
import type { LabelConfig } from "./LabelConfig";



interface ProductData {
  idProduto: number;
  nome: string;
  sku: string;
  precoVenda: number;
  precoMercado: number | null;
  logo?: string | null;
  qtd?: number;
  foiImpresso: boolean;
}

interface PrintLabelModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: ProductData | null;
}

type PrintEngine =
  | "pdf-printjs"
  | "pdf-window"
  | "svg-react-to-print"
  | "svg-window";

const PRINT_ENGINE_OPTIONS: Array<{ value: PrintEngine; label: string }> = [
  { value: "pdf-printjs", label: "PDF (react-pdf + print-js)" },
  { value: "pdf-window", label: "PDF (react-pdf + window.print)" },
  { value: "svg-react-to-print", label: "SVG (jsbarcode + react-to-print)" },
  { value: "svg-window", label: "SVG (jsbarcode + window.print)" },
];

const getPrintCss = (config: LabelConfig) => `
  @page {
    size: ${config.labelW}mm ${config.labelH}mm;
    margin: 0;
  }

  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  html, body {
    margin: 0;
    padding: 0;
  }

  body {
    font-family: Arial, Helvetica, sans-serif;
  }

  .etiqueta-print-grid {
    display: grid;
    grid-template-columns: repeat(${config.labelsPerPage}, ${config.labelW}mm);
    gap: 0 ${config.colGap}mm;
    margin: 0;
    padding: 0;
    width: fit-content;
  }

  .etiqueta-item {
    width: ${config.labelW}mm;
    height: ${config.labelH}mm;
    border: 0;
    padding: 0.8mm;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    page-break-inside: avoid;
    break-inside: avoid;
  }

  .etiqueta-nome {
    width: 100%;
    font-size: 2.6mm;
    line-height: 1.08;
    font-weight: 700;
    text-align: left;
    overflow: hidden;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    min-height: 5.8mm;
  }

  .etiqueta-preco-antigo {
    font-size: 2.1mm;
    line-height: 1;
    min-height: 2.4mm;
  }

  .etiqueta-preco-atual {
    display: flex;
    align-items: baseline;
    gap: 0.4mm;
    font-size: 2.4mm;
    line-height: 1;
    min-height: 3.4mm;
  }

  .etiqueta-preco-atual strong {
    font-size: 4.2mm;
    line-height: 1;
  }

  .etiqueta-barcode-wrap {
    display: flex;
    justify-content: center;
    align-items: center;
    height: 6.8mm;
    width: 100%;
  }

  .etiqueta-barcode {
    width: 100%;
    height: 100%;
  }

  .etiqueta-sku {
    font-size: 2.2mm;
    line-height: 1;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  svg {
    shape-rendering: crispEdges;
    text-rendering: geometricPrecision;
  }
`;

const formatCurrency = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);


export function PrintLabelModal({ isOpen, onClose, product }: Readonly<PrintLabelModalProps>) {
  const { impressoras, selectedId, config, loading, setSelectedId } = usePrintConfig();
  const [printEngine, setPrintEngine] = useState<PrintEngine>("pdf-printjs");
  const produtoAtual = product;

  // Barcode PNG gerado via bwip-js
  const [barcodeDataUrl, setBarcodeDataUrl] = useState<string | null>(null);
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  const domPrintRef = useRef<HTMLDivElement>(null);
  const domSvgRefs = useRef<Array<SVGSVGElement | null>>([]);

  // Gera o barcode sempre que o produto ou config mudar
  useEffect(() => {
    if (!produtoAtual?.sku || !isOpen) return;

    setBarcodeLoading(true);
    generateBarcodeDataUrl(produtoAtual.sku, LABEL_TOKENS.barcodeW, LABEL_TOKENS.barcodeH)
      .then((url) => {
        setBarcodeDataUrl(url);
        setBarcodeLoading(false);
      })
      .catch(() => setBarcodeLoading(false));
  }, [produtoAtual?.sku, config, isOpen]);

  useEffect(() => {
    if (!isOpen || !produtoAtual?.sku) return;

    domSvgRefs.current.forEach((svg) => {
      if (!svg) return;
      try {
        JsBarcode(svg, produtoAtual.sku, {
          format: "CODE128",
          width: 1.25,
          height: 44,
          margin: 0,
          displayValue: false,
        });
      } catch {
        svg.innerHTML = "";
      }
    });
  }, [produtoAtual?.sku, isOpen, config, produtoAtual?.qtd]);

  const quantidade = produtoAtual?.qtd && produtoAtual.qtd > 0 ? produtoAtual.qtd : 1;
  const desconto =
    produtoAtual?.precoMercado && produtoAtual.precoMercado > produtoAtual.precoVenda
      ? Math.round(((produtoAtual.precoMercado - produtoAtual.precoVenda) / produtoAtual.precoMercado) * 100)
      : null;

  const labelKeys = useMemo(
    () =>
      Array.from(
        { length: quantidade },
        (_, idx) => `${produtoAtual?.idProduto ?? "sem-produto"}-${produtoAtual?.sku ?? "sem-sku"}-${idx + 1}`
      ),
    [produtoAtual?.idProduto, produtoAtual?.sku, quantidade]
  );

  // Monta o array de etiquetas (já multiplicado pela quantidade)
  const etiquetas: EtiquetaData[] = new Array(quantidade).fill(null).map(() => ({
    nome: produtoAtual?.nome ?? "",
    sku: produtoAtual?.sku ?? "",
    precoVenda: produtoAtual?.precoVenda ?? 0,
    precoMercado: produtoAtual?.precoMercado ?? null,
    logo: produtoAtual?.logo,
    barcodeDataUrl,
  }));

  const pageStyle = useMemo(() => getPrintCss(config), [config]);

  const reactToPrint = useReactToPrint({
    contentRef: domPrintRef,
    documentTitle: `etiqueta-${produtoAtual?.sku ?? "produto"}`,
    pageStyle,
  });

  const createPdfBlobUrl = async () => {
    const blob = await pdf(
      <EtiquetaDocument products={etiquetas} config={config} />
    ).toBlob();

    return URL.createObjectURL(blob);
  };

  const printPdfWithWindow = async () => {
    const url = await createPdfBlobUrl();
    const printWindow = window.open(url, "_blank");
    if (!printWindow) {
      URL.revokeObjectURL(url);
      return;
    }

    const cleanup = () => URL.revokeObjectURL(url);
    printWindow.addEventListener("afterprint", cleanup, { once: true });
    printWindow.addEventListener(
      "load",
      () => {
        printWindow.focus();
        printWindow.print();
      },
      { once: true }
    );
  };

  const printPdfWithPrintJs = async () => {
    const url = await createPdfBlobUrl();
    printJS({
      printable: url,
      type: "pdf",
      onPrintDialogClose: () => URL.revokeObjectURL(url),
    });
  };

  const printSvgWithWindow = () => {
    const printableContent = domPrintRef.current?.innerHTML;
    if (!printableContent) return;

    const printWindow = window.open("", "_blank", "width=900,height=700");
    if (!printWindow) return;

    const { document } = printWindow;
    const root = document.documentElement;
    root.innerHTML = `
      <head>
        <meta charset="utf-8" />
        <title>Impressão SVG</title>
        <style>${pageStyle}</style>
      </head>
      <body>
        ${printableContent}
      </body>
    `;

    printWindow.addEventListener(
      "load",
      () => {
        printWindow.focus();
        printWindow.print();
      },
      { once: true }
    );
    printWindow.addEventListener(
      "afterprint",
      () => {
        printWindow.close();
      },
      { once: true }
    );
  };

  const handlePrint = async () => {
    setIsPrinting(true);
    try {
      if (printEngine === "pdf-printjs") {
        await printPdfWithPrintJs();
        return;
      }

      if (printEngine === "pdf-window") {
        await printPdfWithWindow();
        return;
      }

      if (printEngine === "svg-react-to-print") {
        reactToPrint();
        return;
      }

      printSvgWithWindow();
    } finally {
      setIsPrinting(false);
    }
  };

  const isPdfEngine = printEngine === "pdf-printjs" || printEngine === "pdf-window";
  const isReady =
    !loading && !isPrinting && (isPdfEngine ? !barcodeLoading && !!barcodeDataUrl : !!produtoAtual?.sku);

  const domPreviewScale = config.previewScale;

  if (!produtoAtual) return null;

  let previewContent: React.ReactNode;
  if (isPdfEngine && isReady) {
    previewContent = (
      <PDFViewer
        width="100%"
        height={280}
        showToolbar={false}
        style={{ border: "none" }}
      >
        <EtiquetaDocument products={etiquetas} config={config} />
      </PDFViewer>
    );
  } else if (isPdfEngine) {
    previewContent = (
      <div className="flex items-center justify-center h-[280px] gap-2 text-sm text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" />
        Gerando prévia…
      </div>
    );
  } else {
    previewContent = (
      <div className="p-3 overflow-auto">
        <div className="inline-block rounded-md bg-white shadow-sm">
          <div className="etiqueta-print-grid" style={{ zoom: domPreviewScale }}>
            {labelKeys.map((key, index) => (
              <div className="etiqueta-item" key={key}>
                <div className="etiqueta-nome">{produtoAtual.nome}</div>
                <div className="etiqueta-preco-antigo">
                  {desconto ? `De: ${formatCurrency(produtoAtual.precoMercado ?? 0)}` : ""}
                </div>
                <div className="etiqueta-preco-atual">
                  <span>{desconto ? "Por:" : "Preço:"}</span>
                  <strong>{formatCurrency(produtoAtual.precoVenda)}</strong>
                </div>
                <div className="etiqueta-barcode-wrap">
                  <svg
                    ref={(el) => {
                      domSvgRefs.current[index] = el;
                    }}
                    className="etiqueta-barcode"
                  />
                </div>
                <div className="etiqueta-sku">{produtoAtual.sku}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader className="pb-2">
          <DialogTitle className="text-base">Pré-visualização da Etiqueta</DialogTitle>
        </DialogHeader>

        {/* Seletor de impressora */}
        {!loading && impressoras.length > 0 && (
          <div className="flex items-center gap-2 px-1">
            <label htmlFor="print-printer-select" className="text-sm text-muted-foreground whitespace-nowrap">
              Impressora:
            </label>
            <select
              id="print-printer-select"
              className="flex-1 text-sm border rounded-md px-2 py-1"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              {impressoras.map((imp) => (
                <option key={imp.identificacao} value={imp.identificacao}>
                  {imp.identificacao} — {imp.largura}×{imp.altura}mm (
                  {imp.qtdPorLinha} por linha)
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex items-center gap-2 px-1">
          <label htmlFor="print-engine-select" className="text-sm text-muted-foreground whitespace-nowrap">
            Estratégia:
          </label>
          <select
            id="print-engine-select"
            className="flex-1 text-sm border rounded-md px-2 py-1"
            value={printEngine}
            onChange={(e) => setPrintEngine(e.target.value as PrintEngine)}
          >
            {PRINT_ENGINE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {/* Preview inline via PDFViewer */}
        <div className="rounded-xl overflow-hidden border border-gray-200 bg-gray-50">
          {previewContent}
        </div>

        <p className="text-xs text-center text-muted-foreground">
          Tamanho real: {config.labelW}mm × {config.labelH}mm
          {quantidade > 1 ? ` · ${quantidade} etiquetas` : ""}
        </p>

        <p className="text-xs text-center text-muted-foreground">
          Dica de diagnóstico: se o PDF sair em branco, teste SVG; se sair desfocado, compare SVG x PDF; se margem estiver errada,
          compare "window.print" x "react-to-print".
        </p>

        <div
          style={{
            position: "fixed",
            left: "-10000px",
            top: 0,
            opacity: 0,
            pointerEvents: "none",
          }}
          aria-hidden="true"
        >
          <style>{pageStyle}</style>
          <div ref={domPrintRef} className="etiqueta-print-grid">
            {labelKeys.map((key, index) => (
              <div className="etiqueta-item" key={key}>
                <div className="etiqueta-nome">{produtoAtual.nome}</div>
                <div className="etiqueta-preco-antigo">
                  {desconto ? `De: ${formatCurrency(produtoAtual.precoMercado ?? 0)}` : ""}
                </div>
                <div className="etiqueta-preco-atual">
                  <span>{desconto ? "Por:" : "Preço:"}</span>
                  <strong>{formatCurrency(produtoAtual.precoVenda)}</strong>
                </div>
                <div className="etiqueta-barcode-wrap">
                  <svg
                    ref={(el) => {
                      domSvgRefs.current[index] = el;
                    }}
                    className="etiqueta-barcode"
                  />
                </div>
                <div className="etiqueta-sku">{produtoAtual.sku}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={handlePrint} disabled={!isReady}>
            {isPrinting || !isReady ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Printer className="w-4 h-4 mr-2" />
            )}
            {isPrinting ? "Preparando..." : "Imprimir"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}