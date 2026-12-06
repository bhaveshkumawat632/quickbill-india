(() => {
  const state = {
    items: [
      { name: "Website Design & Development", hsn: "998314", qty: 1, rate: 15000, gst_rate: 18 },
    ],
    isPro: localStorage.getItem("qb_pro_active") === "1",
    config: null,
    lastGrandTotal: 0,
    lastUpiUri: "",
  };

  const $ = (id) => document.getElementById(id);
  const money = (n) => "₹" + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function updateProBadge() {
    const badge = $("planBadge");
    const watermark = $("pvWatermark");
    if (state.isPro) {
      badge.textContent = "PRO ACTIVE";
      badge.classList.add("pro");
      watermark.classList.add("hidden");
    } else {
      badge.textContent = "FREE PLAN";
      badge.classList.remove("pro");
      watermark.classList.remove("hidden");
    }
  }

  function renderItemsEditor() {
    const container = $("itemsContainer");
    container.innerHTML = "";
    state.items.forEach((item, idx) => {
      const row = document.createElement("div");
      row.className = "item-row";
      row.innerHTML = `
        <div><label>Item</label><input data-idx="${idx}" data-field="name" value="${item.name}"></div>
        <div><label>HSN</label><input data-idx="${idx}" data-field="hsn" value="${item.hsn}"></div>
        <div><label>Qty</label><input type="number" min="0" data-idx="${idx}" data-field="qty" value="${item.qty}"></div>
        <div><label>Rate (₹)</label><input type="number" min="0" data-idx="${idx}" data-field="rate" value="${item.rate}"></div>
        <div><label>GST %</label><input type="number" min="0" max="28" data-idx="${idx}" data-field="gst_rate" value="${item.gst_rate}"></div>
        <button class="btn btn-danger" type="button" data-remove="${idx}">X</button>
      `;
      container.appendChild(row);
    });
  }

  function computeLocalGst() {
    const taxMode = $("taxMode").value;
    const discountPct = Math.max(0, Math.min(100, Number($("discountPct").value || 0)));
    const factor = 1 - discountPct / 100;
    let rawSub = 0, cgst = 0, sgst = 0, igst = 0;

    const computed = state.items.map((it) => {
      const qty = Math.max(0, Number(it.qty || 0));
      const rate = Math.max(0, Number(it.rate || 0));
      const gst = Math.max(0, Math.min(28, Number(it.gst_rate || 0)));
      const base = qty * rate;
      const taxable = base * factor;
      const tax = taxable * (gst / 100);
      rawSub += base;
      if (taxMode === "intra") {
        cgst += tax / 2;
        sgst += tax / 2;
      } else {
        igst += tax;
      }
      return { ...it, qty, rate, gst_rate: gst, line_total: taxable + tax };
    });

    const subtotal = rawSub * factor;
    const taxTotal = cgst + sgst + igst;
    return {
      taxMode,
      subtotal,
      cgst,
      sgst,
      igst,
      grandTotal: subtotal + taxTotal,
      items: computed,
    };
  }

  async function refreshPreview() {
    const calc = computeLocalGst();
    state.lastGrandTotal = calc.grandTotal;

    $("pvDocType").textContent = $("docType").value === "quotation" ? "QUOTATION" : "TAX INVOICE";
    $("pvInvNum").textContent = $("invoiceNumber").value || "INV-001";
    $("pvDate").textContent = new Date().toLocaleDateString("en-IN");
    $("pvSellerName").textContent = $("sellerName").value || "Your Business";
    $("pvSellerGstin").textContent = $("sellerGstin").value ? `GSTIN: ${$("sellerGstin").value}` : "";
    $("pvClientName").textContent = $("clientName").value || "Client";
    $("pvClientGstin").textContent = $("clientGstin").value ? `GSTIN: ${$("clientGstin").value}` : "";
    $("pvClientEmail").textContent = $("clientEmail").value || "";
    $("pvTaxModeLabel").textContent = calc.taxMode === "intra" ? "CGST + SGST (Intra-State)" : "IGST (Inter-State)";

    const tbody = $("pvItemsBody");
    tbody.innerHTML = "";
    calc.items.forEach((it) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${it.name}</td>
        <td>${it.hsn || "-"}</td>
        <td class="num">${it.qty}</td>
        <td class="num">${money(it.rate)}</td>
        <td class="num">${it.gst_rate}%</td>
        <td class="num">${money(it.line_total)}</td>
      `;
      tbody.appendChild(tr);
    });

    $("pvSubtotal").textContent = money(calc.subtotal);
    $("pvCgst").textContent = money(calc.cgst);
    $("pvSgst").textContent = money(calc.sgst);
    $("pvIgst").textContent = money(calc.igst);
    $("pvGrandTotal").textContent = money(calc.grandTotal);

    $("pvCgstRow").classList.toggle("hidden", calc.taxMode !== "intra");
    $("pvSgstRow").classList.toggle("hidden", calc.taxMode !== "intra");
    $("pvIgstRow").classList.toggle("hidden", calc.taxMode === "intra");

    const upi = $("sellerUpi").value.trim();
    if (upi && upi.includes("@")) {
      try {
        const res = await fetch("/api/upi/qr", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            upi_id: upi,
            payee_name: $("sellerName").value || "Merchant",
            amount: Number(calc.grandTotal.toFixed(2)),
            note: $("invoiceNumber").value || "Invoice",
          }),
        });
        if (res.ok) {
          const data = await res.json();
          $("pvUpiImg").src = data.qr_data_url;
          $("pvUpiBox").classList.remove("hidden");
        }
      } catch (_) {
        $("pvUpiBox").classList.add("hidden");
      }
    } else {
      $("pvUpiBox").classList.add("hidden");
    }
  }

  async function saveInvoice() {
    const statusEl = $("invoiceStatusMsg");
    statusEl.textContent = "Saving...";
    try {
      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoice_number: $("invoiceNumber").value.trim(),
          doc_type: $("docType").value,
          seller: { name: $("sellerName").value, gstin: $("sellerGstin").value },
          client: { name: $("clientName").value, gstin: $("clientGstin").value, email: $("clientEmail").value },
          items: state.items,
          tax_mode: $("taxMode").value,
          discount_pct: Number($("discountPct").value || 0),
          upi_id: $("sellerUpi").value.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        statusEl.style.color = "var(--danger)";
        statusEl.textContent = data.detail || "Could not save invoice";
        return;
      }
      statusEl.style.color = "var(--accent)";
      statusEl.textContent = `Saved ${data.invoice.invoice_number} (${money(data.invoice.grand_total)})`;
      loadHistory();
    } catch (err) {
      const calc = computeLocalGst();
      const localList = JSON.parse(localStorage.getItem("qb_local_invoices") || "[]");
      const entry = {
        id: Date.now(),
        invoice_number: $("invoiceNumber").value.trim(),
        doc_type: $("docType").value,
        client: { name: $("clientName").value },
        grand_total: calc.grandTotal,
        status: "draft",
      };
      localList.unshift(entry);
      localStorage.setItem("qb_local_invoices", JSON.stringify(localList.slice(0, 50)));
      statusEl.style.color = "var(--accent)";
      statusEl.textContent = `Saved locally (${entry.invoice_number}) — ${money(entry.grand_total)}`;
      loadHistory();
    }
  }

  async function loadHistory() {
    let invoices = [];
    let stats = { total_documents: 0, total_volume_inr: 0, paid_volume_inr: 0 };
    try {
      const [invRes, statRes] = await Promise.all([fetch("/api/invoices"), fetch("/api/analytics/summary")]);
      if (invRes.ok && statRes.ok) {
        const invData = await invRes.json();
        invoices = invData.invoices;
        stats = await statRes.json();
      } else {
        throw new Error("api unavailable");
      }
    } catch (_) {
      invoices = JSON.parse(localStorage.getItem("qb_local_invoices") || "[]");
      stats.total_documents = invoices.length;
      stats.total_volume_inr = invoices.reduce((a, b) => a + Number(b.grand_total || 0), 0);
      stats.paid_volume_inr = invoices.filter((x) => x.status === "paid").reduce((a, b) => a + Number(b.grand_total || 0), 0);
    }

    $("statDocs").textContent = stats.total_documents;
    $("statTotalVol").textContent = money(stats.total_volume_inr);
    $("statPaidVol").textContent = money(stats.paid_volume_inr);

    const list = $("historyList");
    if (!invoices.length) {
      list.innerHTML = "<p style='color:var(--muted)'>No saved invoices yet.</p>";
      return;
    }
    list.innerHTML = invoices.map((inv) => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--border);gap:10px;flex-wrap:wrap;">
        <div>
          <strong>${inv.invoice_number}</strong> (${inv.doc_type}) — ${inv.client.name || "Client"}
          <div style="font-size:0.78rem;color:var(--muted);">${money(inv.grand_total)} · Status: <strong>${inv.status}</strong></div>
        </div>
        <div style="display:flex;gap:6px;">
          <button class="btn btn-secondary" onclick="window.__qbMarkStatus(${inv.id}, 'paid')">Mark Paid</button>
          <button class="btn btn-danger" onclick="window.__qbDelete(${inv.id})">Delete</button>
        </div>
      </div>
    `).join("");
  }

  window.__qbMarkStatus = async (id, status) => {
    await fetch(`/api/invoices/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    loadHistory();
  };

  window.__qbDelete = async (id) => {
    await fetch(`/api/invoices/${id}`, { method: "DELETE" });
    loadHistory();
  };

  function updateCalculators() {
    const amt = Number($("calcGstAmount").value || 0);
    const rate = Number($("calcGstRate").value || 18);
    const mode = $("calcGstMode").value;
    let base, gst, total;
    if (mode === "exclusive") {
      base = amt;
      gst = amt * (rate / 100);
      total = base + gst;
    } else {
      total = amt;
      base = amt / (1 + rate / 100);
      gst = total - base;
    }
    $("calcGstOut").innerHTML = `
      <div>Base Amount: <strong>${money(base)}</strong></div>
      <div>GST (${rate}%): <strong>${money(gst)}</strong> (CGST ${money(gst / 2)} + SGST ${money(gst / 2)})</div>
      <div>Total: <strong style="color:var(--accent)">${money(total)}</strong></div>
    `;

    const goal = Number($("calcMonthlyGoal").value || 0);
    const hrs = Math.max(1, Number($("calcWeeklyHours").value || 30));
    const exp = Number($("calcExpenses").value || 0);
    const tax = Number($("calcTaxBuf").value || 0) / 100;
    const needed = (goal + exp) / Math.max(0.1, 1 - tax);
    const hourly = needed / (hrs * 4.33);
    $("calcFreelanceOut").innerHTML = `
      <div>Required Monthly Billing: <strong>${money(needed)}</strong></div>
      <div>Minimum Hourly Rate: <strong style="color:var(--accent)">${money(hourly)}/hr</strong></div>
      <div>Suggested Day Rate (8h): <strong>${money(hourly * 8)}/day</strong></div>
    `;
  }

  async function generateStandaloneQr() {
    const err = $("qrError");
    err.textContent = "";
    try {
      const res = await fetch("/api/upi/qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          upi_id: $("qrUpiId").value.trim(),
          payee_name: $("qrPayeeName").value.trim() || "Merchant",
          amount: $("qrAmount").value ? Number($("qrAmount").value) : null,
          note: $("qrNote").value.trim() || "Payment",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        err.textContent = data.detail || "Invalid UPI ID";
        return;
      }
      state.lastUpiUri = data.upi_uri;
      $("standaloneQrImg").src = data.qr_data_url;
      $("standaloneQrImg").classList.remove("hidden");
      $("standaloneUpiUri").textContent = data.upi_uri;
      $("downloadQrLink").href = data.qr_data_url;
      $("downloadQrLink").classList.remove("hidden");
    } catch (_) {
      err.textContent = "Backend required for PNG QR generation.";
    }
  }

  async function loadConfig() {
    let cfg = window.__QUICKBILL_CONFIG__ || null;
    try {
      const res = await fetch("/api/config");
      if (res.ok) cfg = await res.json();
    } catch (_) {}
    if (!cfg) return;
    state.config = cfg;
    $("proPriceText").textContent = `₹${cfg.pro_price_inr}`;
    $("proUpiDisplay").textContent = cfg.pro_upi_id;
    if (cfg.pro_qr_data_url) {
      $("proQrImg").src = cfg.pro_qr_data_url;
      $("proQrImg").classList.remove("hidden");
    }
    if (cfg.pro_payment_link) {
      $("proPayLink").href = cfg.pro_payment_link;
      $("proLinkWrap").classList.remove("hidden");
    }
    if (cfg.adsense_enabled && cfg.adsense_client) {
      const ad = $("adContainer");
      ad.classList.remove("hidden");
      ad.innerHTML = `<ins class="adsbygoogle" style="display:block" data-ad-client="${cfg.adsense_client}" data-ad-slot="${cfg.adsense_slot || ""}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
    }
    if (cfg.affiliate_amazon_tag) {
      const gear = $("affiliateGear");
      const links = $("affiliateLinks");
      const tag = encodeURIComponent(cfg.affiliate_amazon_tag);
      const items = [
        ["Thermal Receipt Printer", `https://www.amazon.in/s?k=thermal+bill+printer+usb&tag=${tag}`],
        ["USB Barcode Scanner", `https://www.amazon.in/s?k=usb+barcode+scanner+india&tag=${tag}`],
        ["GST & Accounting Registers", `https://www.amazon.in/s?k=gst+bill+book+register&tag=${tag}`],
        ["Laptop Stand for Desk", `https://www.amazon.in/s?k=aluminum+laptop+stand&tag=${tag}`],
      ];
      links.innerHTML = items
        .map(([label, url]) => `<a class="btn btn-secondary" href="${url}" target="_blank" rel="noopener sponsored">${label}</a>`)
        .join("");
      gear.classList.remove("hidden");
    }
  }

  // Event bindings
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.add("hidden"));
      btn.classList.add("active");
      $(btn.dataset.tab).classList.remove("hidden");
      if (btn.dataset.tab === "tab-history") loadHistory();
    });
  });

  $("itemsContainer").addEventListener("input", (e) => {
    const idx = e.target.dataset.idx;
    const field = e.target.dataset.field;
    if (idx !== undefined && field) {
      state.items[Number(idx)][field] = e.target.value;
      refreshPreview();
    }
  });

  $("itemsContainer").addEventListener("click", (e) => {
    const rm = e.target.dataset.remove;
    if (rm !== undefined && state.items.length > 1) {
      state.items.splice(Number(rm), 1);
      renderItemsEditor();
      refreshPreview();
    }
  });

  ["docType", "invoiceNumber", "sellerName", "sellerGstin", "sellerUpi", "taxMode", "clientName", "clientGstin", "clientEmail", "discountPct"].forEach((id) => {
    $(id).addEventListener("input", refreshPreview);
  });

  ["calcGstAmount", "calcGstRate", "calcGstMode", "calcMonthlyGoal", "calcWeeklyHours", "calcExpenses", "calcTaxBuf"].forEach((id) => {
    $(id).addEventListener("input", updateCalculators);
  });

  $("addItemBtn").addEventListener("click", () => {
    state.items.push({ name: "Additional Service", hsn: "", qty: 1, rate: 2500, gst_rate: 18 });
    renderItemsEditor();
    refreshPreview();
  });

  $("saveInvoiceBtn").addEventListener("click", saveInvoice);
  $("printBtn").addEventListener("click", () => window.print());
  $("whatsappBtn").addEventListener("click", () => {
    const msg = encodeURIComponent(
      `Invoice ${$("invoiceNumber").value} from ${$("sellerName").value}\nAmount: ${money(state.lastGrandTotal)}\n${$("sellerUpi").value ? "UPI: " + $("sellerUpi").value : ""}`
    );
    window.open(`https://wa.me/?text=${msg}`, "_blank", "noopener");
  });

  $("genQrBtn").addEventListener("click", generateStandaloneQr);
  $("copyUpiLinkBtn").addEventListener("click", () => {
    if (state.lastUpiUri) navigator.clipboard?.writeText(state.lastUpiUri);
  });

  $("openProBtn").addEventListener("click", async () => {
    $("proModal").classList.remove("hidden");
    const upiId = state.config?.pro_upi_id || "8591663742@ptyes";
    const price = state.config?.pro_price_inr || 199;
    try {
      const res = await fetch("/api/upi/qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          upi_id: upiId,
          payee_name: "QuickBill India Pro",
          amount: Number(price),
          note: "QuickBill Pro Upgrade",
        }),
      });
      if (res.ok) {
        const data = await res.json();
        $("proQrImg").src = data.qr_data_url;
        $("proQrImg").classList.remove("hidden");
      }
    } catch (_) {}
  });
  $("closeProBtn").addEventListener("click", () => $("proModal").classList.add("hidden"));
  $("verifyLicenseBtn").addEventListener("click", async () => {
    const key = $("licenseKeyInput").value.trim();
    const msg = $("licenseStatusMsg");
    try {
      const res = await fetch("/api/license/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ license_key: key }),
      });
      const data = await res.json();
      if (data.valid) {
        state.isPro = true;
        localStorage.setItem("qb_pro_active", "1");
        updateProBadge();
        msg.style.color = "var(--accent)";
        msg.textContent = "Pro activated! Branding removed.";
      } else {
        msg.style.color = "var(--danger)";
        msg.textContent = "Invalid license key.";
      }
    } catch (_) {
      msg.style.color = "var(--danger)";
      msg.textContent = "Unable to verify license right now.";
    }
  });

  function injectSeoSchema() {
    const schema = {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      "name": "QuickBill India",
      "applicationCategory": "BusinessApplication",
      "operatingSystem": "Web",
      "offers": { "@type": "Offer", "price": "0", "priceCurrency": "INR" },
      "description": "Free GST Invoice, Quotation & UPI Payment QR Code Generator for Indian freelancers and small businesses.",
    };
    const s = document.createElement("script");
    s.type = "application/ld+json";
    s.textContent = JSON.stringify(schema);
    document.head.appendChild(s);
  }

  // Boot
  injectSeoSchema();
  updateProBadge();
  renderItemsEditor();
  refreshPreview();
  updateCalculators();
  loadConfig();
})();
