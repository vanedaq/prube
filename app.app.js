/* ===== utilidades ===== */
const fmt = (v) => new Intl.NumberFormat("es-CO",{style:"currency",currency:"COP",minimumFractionDigits:0}).format(v||0);

/** "1,84" -> 0.0184 (acepta coma). */
function parsePctComma(str){
  const s = String(str||"").trim().replace(".",",");
  if(!/^\d+(,\d{1,3})?$/.test(s)) return NaN;
  const [ent,dec=""]=s.split(",");
  const n = Number(ent) + (dec? Number(dec)/Math.pow(10,dec.length):0);
  return n/100;
}
function formatPctComma(frac,decimals=2){
  const p=(Number(frac||0)*100).toFixed(decimals);
  return p.replace(".",",");
}

/* ===== App ===== */
class Finanzas {
  constructor(){
    this.key="organizadorFinanciero";
    this.selKey="organizadorFinanciero_mesesel";
    // Usar solo el mes actual sin año
    const ahora = new Date();
    this.iniMes = String(ahora.getMonth() + 1).padStart(2, '0');
    this.mes = localStorage.getItem(this.selKey) || this.iniMes;
    
    console.log("Inicializando app. Mes inicial:", this.iniMes, "Mes actual:", this.mes);
    
    this.data = this.load();

    this.cacheEls();
    this.bindUI();
    this.buildMonths();
    this.renderAll();

    if("serviceWorker" in navigator){
      navigator.serviceWorker.register("./sw.js").catch(()=>{});
    }
  }

  cacheEls(){
    console.log("Cacheando elementos del DOM...");
    this.tabs=[...document.querySelectorAll(".tab")];
    this.panels=[...document.querySelectorAll(".panel")];
    this.toastEl=document.getElementById("toast");
    this.sel=document.getElementById("mesSelector");
    
    if(!this.sel) {
      console.error("ELEMENTO mesSelector NO ENCONTRADO EN EL DOM");
    } else {
      console.log("Elemento mesSelector encontrado correctamente");
    }
    
    this.btns={
      addIngreso: document.getElementById("addIngreso"),
      addFijo: document.getElementById("addFijo"),
      addTarjeta: document.getElementById("addTarjeta"),
      addCredito: document.getElementById("addCredito"),
      addCompra: document.getElementById("addCompra"),
      addAhorro2: document.getElementById("addAhorro2"),
      duplicate: document.getElementById("duplicateBtn"),
      duplicateTo: document.getElementById("duplicateToBtn"),
      closeMonth: document.getElementById("closeMonthBtn"),
      import: document.getElementById("importBtn"),
      importFile: document.getElementById("importFile"),
      export: document.getElementById("exportBtn"),
      reset: document.getElementById("resetBtn"),
      modal: document.getElementById("modal"),
      modalForm: document.getElementById("modalForm"),
      modalTitle: document.getElementById("modalTitle"),
      closeModal: document.getElementById("closeModal"),
    };
  }

  bindUI(){
    this.tabs.forEach(t=>t.addEventListener("click",()=>this.showTab(t.dataset.tab)));
    if(this.sel) this.sel.addEventListener("change",(e)=>{ this.mes=e.target.value; localStorage.setItem(this.selKey,this.mes); this.ensureMonth(this.mes); this.renderAll(); this.toast("Mes cambiado"); });
    
    // Navegación de subtabs del Plan de Ahorro
    document.addEventListener("click", (e) => {
      if(e.target.classList.contains("savings-tab")) {
        this.showSavingsView(e.target.dataset.savingsTab);
      }
    });
    
    Object.entries(this.btns).forEach(([k,el])=>{
      if(!el) return;
      if(k==="addIngreso") el.onclick=()=>this.openForm("ingreso");
      if(k==="addFijo") el.onclick=()=>this.openForm("fijo");
      if(k==="addTarjeta") el.onclick=()=>this.openForm("tarjeta");
      if(k==="addCredito") el.onclick=()=>this.openForm("credito");
      if(k==="addCompra") el.onclick=()=>this.openForm("compra");
      if(k==="addAhorro2") el.onclick=()=>this.openForm("ahorro");
      if(k==="duplicate") el.onclick=()=>this.duplicateToNextMonth();
      if(k==="duplicateTo") el.onclick=()=>this.duplicateToChosenMonth();
      if(k==="closeMonth") el.onclick=()=>this.toggleCloseMonth();
      if(k==="import") el.onclick=()=>this.btns.importFile && this.btns.importFile.click();
      if(k==="importFile") el.onchange=(e)=>this.importFromFile(e);
      if(k==="export") el.onclick=()=>this.export();
      if(k==="reset") el.onclick=()=>this.reset();
      if(k==="closeModal") el.onclick=()=>this.closeModal();
    });

    // Delegación acciones: edit, del, paid, addsave
    document.body.addEventListener("click",(ev)=>{
      const a = ev.target.closest("a[data-action], button[data-action]");
      if(!a) return;
      ev.preventDefault();
      const act=a.dataset.action, key=a.dataset.key, id=parseInt(a.dataset.id);
      if(act==="edit") this.edit(key,id);
      if(act==="del") this.del(key,id);
      if(act==="paid") this.togglePaid(key,id);
      if(act==="addsave") this.addAhorroMonto(id);
    });

    // cerrar modal si click fuera del box
    this.btns.modal.addEventListener("click",(e)=>{ if(e.target.id==="modal") this.closeModal(); });
    document.addEventListener("keydown",(e)=>{ if(e.key==="Escape") this.closeModal(); });

    // normalize number inputs on change (coma->dot)
    document.body.addEventListener("change",(e)=>{
      const el=e.target;
      if(!el) return;
      if(el.dataset.normalize==="coma"){
        el.value = el.value.replace(/\./g,",");
      }
    });

    // Marcar todo pagado por sección
    const markAll = (panelBtnId, key)=>{
      const b=document.getElementById(panelBtnId); if(!b) return;
      b.onclick=()=>this.markAllPaid(key);
    };
    markAll("markAllFijos","gastosFijos");
    markAll("markAllTarjetas","tarjetas");
    markAll("markAllCreditos","creditos");
    markAll("markAllCompras","gastosCompras");
  }

  showTab(name){
    this.tabs.forEach(t=>t.classList.toggle("active",t.dataset.tab===name));
    this.panels.forEach(p=>p.classList.toggle("hidden",p.id!==name));
  }

  showSavingsView(viewName){
    // Cambiar tabs activos
    document.querySelectorAll('.savings-tab').forEach(t => 
      t.classList.toggle('active', t.dataset.savingsTab === viewName)
    );
    
    // Cambiar vistas activas
    document.querySelectorAll('.savings-view').forEach(v => 
      v.classList.toggle('active', v.id === viewName + '-view')
    );
  }

  uid(){ return Date.now()+Math.floor(Math.random()*1e6); }

  load(){
    try{ const raw=localStorage.getItem(this.key); if(raw) return JSON.parse(raw); }catch{}
    // seed con datos de ejemplo para el mes actual
    const seed={}; seed[this.iniMes]={
      ingresos:[{id:this.uid(),nombre:"Salario",monto:3500000,fecha:"01"}],
      gastosFijos:[{id:this.uid(),nombre:"Arriendo",monto:1200000,fecha:"01",paid:false}],
      tarjetas:[],
      creditos:[],
      gastosCompras:[{id:this.uid(),nombre:"Supermercado",monto:400000,fecha:"10",paid:false}],
      ahorros:[{id:this.uid(),nombre:"Emergencias",meta:5000000,actual:1200000,fecha:"01",mensual:0}]
    };
    return seed;
  }
  save(){ try{ localStorage.setItem(this.key,JSON.stringify(this.data)); }catch{} }

  // Función mejorada para buscar el mes anterior (con lógica circular)
  findPreviousMonth(targetMes) {
    const mesNum = parseInt(targetMes);
    const prevMes = mesNum === 1 ? 12 : mesNum - 1;
    const prevKey = String(prevMes).padStart(2, '0');
    
    return this.data[prevKey] ? prevKey : null;
  }

  // Siguiente mes (lógica circular 12->01)
  findNextMonth(targetMes) {
    const mesNum = parseInt(targetMes);
    const nextMes = mesNum === 12 ? 1 : mesNum + 1;
    return String(nextMes).padStart(2, '0');
  }

  ensureMonth(key){
    if(this.data[key]) return;
    
    // Buscar mes anterior para copiar datos
    const prevKey = this.findPreviousMonth(key);
    
    if(prevKey && this.data[prevKey]){
      const copy = JSON.parse(JSON.stringify(this.data[prevKey]));
      
      // Reasignar IDs y actualizar fechas, mantener flags de paid
      Object.keys(copy).forEach(k=>{
        if(Array.isArray(copy[k])){
          copy[k]=copy[k].map(item=>{
            const it=Object.assign({}, item);
            it.id=this.uid();
            if(it.fecha) it.fecha = "01"; // Solo día del mes
            
            // Para tarjetas y créditos, resetear el estado de "paid" pero mantener cuotas pagadas
            if(k === 'gastosFijos' || k === 'gastosCompras') {
              it.paid = false; // Resetear estado de pago para gastos fijos y compras
            }
            if(k === 'tarjetas' || k === 'creditos') {
              it.paid = false; // Resetear estado de pago mensual
              // Incrementar cuotas pagadas automáticamente al crear nuevo mes
              if(it.cuotasPagadas < it.numeroCuotas) {
                it.cuotasPagadas = Math.min(it.numeroCuotas, (it.cuotasPagadas || 0) + 1);
              }
            }
            // Para ahorros, resetear el monto mensual (dinero apartado este mes)
            if(k === 'ahorros') {
              it.mensual = 0; // Resetear ahorro mensual al crear nuevo mes
            }
            
            return it;
          });
        }
      });
      this.data[key]=copy;
      
      const meses = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 
                    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
      this.toast(`Datos copiados de ${meses[parseInt(prevKey)]} - Cuotas actualizadas automáticamente`);
    }else{
      // Si no hay datos previos, crear estructura vacía
      this.data[key]={ingresos:[],gastosFijos:[],tarjetas:[],creditos:[],gastosCompras:[],ahorros:[]};
    }
    this.save();
  }

  // Duplicar mes actual al siguiente con reseteo de pagos
  duplicateToNextMonth(){
    const fromKey = this.mes;
    const toKey = this.findNextMonth(fromKey);
    const from = this.data[fromKey];
    if(!from){ this.toast("No hay datos para duplicar"); return; }

    const exists = this.data[toKey];
    const hasData = exists && (
      (exists.ingresos&&exists.ingresos.length) ||
      (exists.gastosFijos&&exists.gastosFijos.length) ||
      (exists.tarjetas&&exists.tarjetas.length) ||
      (exists.creditos&&exists.creditos.length) ||
      (exists.gastosCompras&&exists.gastosCompras.length) ||
      (exists.ahorros&&exists.ahorros.length)
    );
    if(hasData && !confirm("El próximo mes ya tiene datos. ¿Reemplazar con una copia del mes actual?")){
      return;
    }

    const copy = JSON.parse(JSON.stringify(from));
    Object.keys(copy).forEach(k=>{
      if(Array.isArray(copy[k])){
        copy[k]=copy[k].map(item=>{
          const it=Object.assign({}, item);
          it.id=this.uid();
          if(it.fecha) it.fecha = "01";
          if(k === 'gastosFijos' || k === 'gastosCompras') it.paid=false;
          if(k === 'tarjetas' || k === 'creditos') {
            it.paid=false; // Resetear estado de pago mensual
            // Incrementar cuotas pagadas automáticamente
            if(it.cuotasPagadas < it.numeroCuotas) {
              it.cuotasPagadas = Math.min(it.numeroCuotas, (it.cuotasPagadas || 0) + 1);
            }
          }
          // Para ahorros, resetear el monto mensual (dinero apartado este mes)
          if(k === 'ahorros') {
            it.mensual = 0; // Resetear ahorro mensual al duplicar mes
          }
          return it;
        });
      }
    });

    this.data[toKey]=copy;
    this.mes=toKey;
    localStorage.setItem(this.selKey,this.mes);
    if(this.sel) this.sel.value=this.mes;
    this.save();
    this.renderAll();
    const meses = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    this.toast(`Mes duplicado a ${meses[parseInt(toKey)]} - Cuotas actualizadas automáticamente`);
  }

  // Duplicar a un mes elegido
  duplicateToChosenMonth(){
    const meses = ['01','02','03','04','05','06','07','08','09','10','11','12'];
    const nombre = ['', 'Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
    const to = prompt("¿A qué mes duplicar? (01-12)", this.findNextMonth(this.mes));
    if(!to || !meses.includes(to)) { this.toast("Mes inválido"); return; }
    const fromKey=this.mes, toKey=to, from=this.data[fromKey];
    if(!from){ this.toast("No hay datos para duplicar"); return; }
    const exists=this.data[toKey];
    const hasData = exists && ((exists.ingresos&&exists.ingresos.length) || (exists.gastosFijos&&exists.gastosFijos.length) || (exists.tarjetas&&exists.tarjetas.length) || (exists.creditos&&exists.creditos.length) || (exists.gastosCompras&&exists.gastosCompras.length) || (exists.ahorros&&exists.ahorros.length));
    if(hasData && !confirm("Ese mes ya tiene datos. ¿Reemplazar?")) return;
    const copy = JSON.parse(JSON.stringify(from));
    Object.keys(copy).forEach(k=>{ 
      if(Array.isArray(copy[k])){ 
        copy[k]=copy[k].map(item=>{ 
          const it={...item}; 
          it.id=this.uid(); 
          if(it.fecha) it.fecha="01"; 
          if(k==='gastosFijos'||k==='gastosCompras') it.paid=false; 
          if(k==='tarjetas'||k==='creditos') {
            it.paid=false; // Resetear estado de pago mensual
            // Incrementar cuotas pagadas automáticamente
            if(it.cuotasPagadas < it.numeroCuotas) {
              it.cuotasPagadas = Math.min(it.numeroCuotas, (it.cuotasPagadas || 0) + 1);
            }
          }
          // Para ahorros, resetear el monto mensual (dinero apartado este mes)
          if(k === 'ahorros') {
            it.mensual = 0; // Resetear ahorro mensual al duplicar mes
          }
          return it; 
        }); 
      }
    });
    this.data[toKey]=copy; this.mes=toKey; localStorage.setItem(this.selKey,this.mes); if(this.sel) this.sel.value=this.mes; this.save(); this.renderAll(); this.toast(`Mes duplicado a ${nombre[parseInt(toKey)]} - Cuotas actualizadas automáticamente`);
  }

  // Plantilla de fijos: guardar los fijos actuales como plantilla y cargarla
  saveFijosTemplate(){ try{ localStorage.setItem(this.key+"_tpl_fijos", JSON.stringify(this.mesData.gastosFijos||[])); this.toast("Plantilla de fijos guardada"); }catch{} }
  loadFijosTemplate(){ try{ const raw=localStorage.getItem(this.key+"_tpl_fijos"); if(!raw){ this.toast("No hay plantilla guardada"); return; } const arr=JSON.parse(raw)||[]; const d=this.mesData; (arr||[]).forEach(x=>{ const it={...x,id:this.uid(),paid:false}; if(it.fecha) it.fecha="01"; d.gastosFijos.push(it); }); this.save(); this.renderAll(); this.toast("Plantilla aplicada"); }catch{} }

  // Cerrar/Reabrir mes
  isMonthClosed(key){ const metaKey=this.key+"_closed_"+key; return localStorage.getItem(metaKey)==="1"; }
  setMonthClosed(key,closed){ const metaKey=this.key+"_closed_"+key; if(closed) localStorage.setItem(metaKey,"1"); else localStorage.removeItem(metaKey); }
  toggleCloseMonth(){ const closed=this.isMonthClosed(this.mes); const ok=confirm(closed?"¿Reabrir este mes?":"¿Cerrar este mes? No podrás editar."); if(!ok) return; this.setMonthClosed(this.mes,!closed); this.renderAll(); this.toast(closed?"Mes reabierto":"Mes cerrado"); }

  // Bloquear acciones si el mes está cerrado
  monthIsLocked(){ return this.isMonthClosed(this.mes); }

  // Marcar todo pagado por sección
  markAllPaid(key){ const d=this.mesData; if(!d[key]) return; (d[key]||[]).forEach(it=>{ it.paid=true; if((key==="tarjetas"||key==="creditos") && it.cuotasPagadas < it.numeroCuotas){ it.cuotasPagadas = Math.min(it.numeroCuotas,(it.cuotasPagadas||0)+1); } }); this.save(); this.renderAll(); this.toast("Todo marcado pagado"); }

  // Importar desde archivo JSON exportado
  async importFromFile(e){ const file=e.target.files && e.target.files[0]; if(!file) return; try{ const text=await file.text(); const json=JSON.parse(text); if(json && json.datos){ this.data=json.datos; if(json.mes) this.mes=json.mes; localStorage.setItem(this.selKey,this.mes); this.buildMonths(); this.renderAll(); this.toast("Importado"); } else { this.toast("Archivo inválido"); } } catch(err){ this.toast("Error importando"); } finally { e.target.value=""; }
  }

  buildMonths(){
    const sel=this.sel; 
    if(!sel) {
      console.error("Selector de meses no encontrado");
      return;
    }
    
    sel.innerHTML="";
    
    // Solo 12 meses sin año
    const meses = [
      {val: '01', txt: 'Enero'},
      {val: '02', txt: 'Febrero'},
      {val: '03', txt: 'Marzo'},
      {val: '04', txt: 'Abril'},
      {val: '05', txt: 'Mayo'},
      {val: '06', txt: 'Junio'},
      {val: '07', txt: 'Julio'},
      {val: '08', txt: 'Agosto'},
      {val: '09', txt: 'Septiembre'},
      {val: '10', txt: 'Octubre'},
      {val: '11', txt: 'Noviembre'},
      {val: '12', txt: 'Diciembre'}
    ];
    
    console.log("Construyendo selector de meses. Mes actual:", this.mes);
    
    meses.forEach(({val, txt}) => {
      const opt = document.createElement("option");
      opt.value = val; 
      opt.textContent = txt; 
      if(val === this.mes) {
        opt.selected = true;
        console.log("Mes seleccionado:", txt);
      }
      sel.appendChild(opt);
    });
    
    // Verificar que se crearon las opciones
    console.log("Opciones creadas:", sel.children.length);
    
    this.ensureMonth(this.mes);
  }

  rateFromInput(pctStr){ const r=parsePctComma(pctStr); return isNaN(r)?0:r; }

  /** cuota francés + aval + IVA-aval */
  cuota(M,i,n,avalPct=0,ivaAvalPct=0){
    if(!n||n<=0) return 0;
    let base;
    if(!i) base = M / n;
    else {
      const f = Math.pow(1+i,n);
      base = (M * i * f) / (f - 1);
    }
    const avalMensual = (M * (avalPct||0)) / n;
    const ivaAvalMensual = avalMensual * (ivaAvalPct||0);
    return Math.round(base + avalMensual + ivaAvalMensual);
  }

  recalcDeudas(d){
    (d.tarjetas||[]).forEach(it=>{
      const nueva=this.cuota(Number(it.montoTotal||0),Number(it.tasaMensual||0),parseInt(it.numeroCuotas||0));
      if(!it.cuotaMensual || Math.abs((it.cuotaMensual||0)-nueva)>1) it.cuotaMensual=nueva;
      // Normalizar cuota de manejo si no existe
      if(typeof it.manejoMensual!=="number") it.manejoMensual=0;
    });
    (d.creditos||[]).forEach(it=>{
      const nueva=this.cuota(
        Number(it.montoTotal||0),
        Number(it.tasaMensual||0),
        parseInt(it.numeroCuotas||0),
        Number(it.avalPct||0),
        Number(it.ivaAvalPct||0)
      );
      if(!it.cuotaMensual || Math.abs((it.cuotaMensual||0)-nueva)>1) it.cuotaMensual=nueva;
    });
  }

  get mesData(){ this.ensureMonth(this.mes); return this.data[this.mes]; }

  renderAll(){
    const d = this.mesData;
    this.recalcDeudas(d);
    this.save();

    this.renderList("listaIngresos", d.ingresos, i=>this.rowGeneric("💵",i,"ingresos",i.monto));
    this.renderList("listaFijos", d.gastosFijos, i=>this.rowGeneric("🏠",i,"gastosFijos",i.monto));
    this.renderList("listaTarjetas", d.tarjetas, i=>this.rowTarjeta(i,"tarjetas"));
    this.renderList("listaCreditos", d.creditos, i=>this.rowCredito(i,"creditos"));
    this.renderList("listaCompras", d.gastosCompras, i=>this.rowGeneric("🛒",i,"gastosCompras",i.monto));
    this.renderList("listaAhorros", d.ahorros, i=>this.rowAhorro(i,"ahorros"));

    const totalIng = d.ingresos.reduce((s,x)=>s+(x.monto||0),0);
    // Calcular solo gastos pagados para el disponible
    const totalFix = d.gastosFijos.reduce((s,x)=>s+((x.paid?x.monto:0)||0),0);
    const totalTar = d.tarjetas.reduce((s,x)=>s+((x.paid?(x.cuotaMensual||0)+(x.manejoMensual||0):0)||0),0);
    const totalCre = d.creditos.reduce((s,x)=>s+((x.paid?x.cuotaMensual:0)||0),0);
    const totalCom = d.gastosCompras.reduce((s,x)=>s+((x.paid?x.monto:0)||0),0);
    const totalAho = d.ahorros.reduce((s,x)=>s+(x.actual||0),0);
    // Calcular ahorros mensuales (dinero apartado este mes) - siempre se descuenta
    const totalAhorroMensual = d.ahorros.reduce((s,x)=>s+(x.mensual||0),0);
    // Para mostrar el total de gastos (todos, pagados y no pagados)
    const totalFixAll = d.gastosFijos.reduce((s,x)=>s+(x.monto||0),0);
    const totalTarAll = d.tarjetas.reduce((s,x)=>s+(x.cuotaMensual||0)+(x.manejoMensual||0),0);
    const totalCreAll = d.creditos.reduce((s,x)=>s+(x.cuotaMensual||0),0);
    const totalComAll = d.gastosCompras.reduce((s,x)=>s+(x.monto||0),0);
    const totalG = totalFixAll + totalTarAll + totalCreAll + totalComAll;
    // El disponible es ingresos menos gastos pagados menos ahorros mensuales
    const libre = totalIng - totalFix - totalTar - totalCre - totalCom - totalAhorroMensual;

    const set=(id,val)=>{ const el=document.getElementById(id); if(el) el.textContent=val; };
    set("sumIngresos",fmt(totalIng)); set("sumFijos",fmt(totalFixAll));
    set("sumTarjetas",fmt(totalTarAll)); set("sumCreditos",fmt(totalCreAll));
    set("sumCompras",fmt(totalComAll)); set("sumAhorros",fmt(totalAho));
    set("sumGastos",fmt(totalG)); set("sumLibre",fmt(libre));

    this.renderDashboard(totalIng,totalG,libre);
    this.renderMetas(d.ahorros);
    this.renderHistorial();
    this.renderConsejos(totalIng,totalG);
    this.renderPlanAhorro();
  }

  renderList(id,arr,row){
    const el=document.getElementById(id); if(!el) return;
    el.innerHTML = arr && arr.length ? arr.map(row).join("") : '<p class="meta">Sin registros.</p>';
  }

  rowGeneric(icon,i,key,monto){
    const paidClass = i.paid ? "is-paid" : "";
    return `<div class="item ${paidClass}">
      <div class="row">
        <div>${icon} <b>${i.nombre}</b><div class="meta">${i.fecha||""}</div></div>
        <div><b>${fmt(monto)}</b></div>
      </div>
      <div class="actions">
        <a data-action="edit" data-key="${key}" data-id="${i.id}" href="#">✏️ Editar</a>
        <a data-action="del" data-key="${key}" data-id="${i.id}" href="#">🗑️ Eliminar</a>
        <button data-action="paid" data-key="${key}" data-id="${i.id}" class="pill paid">${i.paid? "✅ Pagado":"Marcar Pago"}</button>
      </div>
    </div>`;
  }

  rowTarjeta(i,key){
    const paidClass = i.paid ? "is-paid" : "";
    const totalMensual = (i.cuotaMensual || 0) + (i.manejoMensual || 0);
    return `<div class="item ${paidClass}">
      <div class="row">
        <div>💳 <b>${i.nombre}</b>
          <div class="meta">Cuota ${fmt(i.cuotaMensual)}${(i.manejoMensual||0)?` + manejo ${fmt(i.manejoMensual)}`:""} · ${i.cuotasPagadas||0}/${i.numeroCuotas} · tasa ${formatPctComma(i.tasaMensual)}%</div>
        </div>
        <div><b>Total ${fmt(i.montoTotal)}</b><div class="meta">Mensual: ${fmt(totalMensual)}</div></div>
      </div>
      <div class="actions">
        <a data-action="edit" data-key="${key}" data-id="${i.id}" href="#">✏️ Editar</a>
        <a data-action="del" data-key="${key}" data-id="${i.id}" href="#">🗑️ Eliminar</a>
        <button data-action="paid" data-key="${key}" data-id="${i.id}" class="pill paid">${i.paid? "✅ Pagado":"Marcar Pago"}</button>
      </div>
    </div>`;
  }

  rowCredito(i,key){
    const paidClass = i.paid ? "is-paid" : "";
    return `<div class="item ${paidClass}">
      <div class="row">
        <div>🏦 <b>${i.nombre}</b>
          <div class="meta">Cuota ${fmt(i.cuotaMensual)} · ${i.cuotasPagadas||0}/${i.numeroCuotas}
            · tasa ${formatPctComma(i.tasaMensual)}%
            ${i.avalPct?` · aval ${formatPctComma(i.avalPct)}%`:``}
            ${i.ivaAvalPct?` + IVA ${formatPctComma(i.ivaAvalPct)}%`:``}
          </div>
        </div>
        <div><b>Total ${fmt(i.montoTotal)}</b></div>
      </div>
      <div class="actions">
        <a data-action="edit" data-key="${key}" data-id="${i.id}" href="#">✏️ Editar</a>
        <a data-action="del" data-key="${key}" data-id="${i.id}" href="#">🗑️ Eliminar</a>
        <button data-action="paid" data-key="${key}" data-id="${i.id}" class="pill paid">${i.paid? "✅ Pagado":"Marcar Pago"}</button>
      </div>
    </div>`;
  }

  rowAhorro(i,key){
    const p=i.meta?((i.actual/i.meta)*100).toFixed(1):0;
    const w=i.meta?Math.min(100,(i.actual/i.meta)*100):0;
    return `<div class="item">
      <div class="row">
        <div>💎 <b>${i.nombre}</b><div class="meta">Meta ${fmt(i.meta)} · ${i.fecha||""}</div></div>
        <div><b>${fmt(i.actual)}</b></div>
      </div>
      <div class="meta">${p}%</div>
      <div style="background:#eef0f6;height:8px;border-radius:6px;margin-top:6px">
        <div style="width:${w.toFixed(1)}%;height:100%;background:#6c5ce7;border-radius:6px"></div>
      </div>
      <div class="actions">
        <a data-action="addsave" data-id="${i.id}" href="#">💰 Añadir</a>
        <a data-action="edit" data-key="${key}" data-id="${i.id}" href="#">✏️ Editar</a>
        <a data-action="del" data-key="${key}" data-id="${i.id}" href="#">🗑️ Eliminar</a>
      </div>
    </div>`;
  }

  renderDashboard(ing,gastos,libre){
    const tasa=ing?((libre/ing)*100).toFixed(1):0;
    const color=libre>=0?"#00b894":"#ff6b6b";
    const el=document.getElementById("analisisMensual");
    if(!el) return;
    
    let consejo = "";
    if(tasa < 10){
      consejo = `<div style="background:#fef3c7;border:1px solid #f59e0b;border-radius:8px;padding:12px;margin-top:12px;font-size:14px">
        💡 <strong>Tip:</strong> Visita la pestaña "📚 Plan de Ahorro" para estrategias que te ayuden a mejorar tu capacidad de ahorro.
      </div>`;
    } else if(tasa >= 20){
      consejo = `<div style="background:#d1fae5;border:1px solid #10b981;border-radius:8px;padding:12px;margin-top:12px;font-size:14px">
        🏆 <strong>¡Excelente!</strong> Tienes gran disciplina de ahorro. Explora el "📚 Plan de Ahorro" para maximizar el crecimiento de tu dinero.
      </div>`;
    }
    
    el.innerHTML=`<div class="item"><b style="color:${color}">${fmt(libre)}</b> de balance — Ahorro ${tasa}%</div>${consejo}`;
  }


  renderMetas(ahorros){
    const el=document.getElementById("metasAhorro"); if(!el) return;
    if(!ahorros.length){ el.innerHTML='<p class="meta">Crea una meta para empezar.</p>'; return; }
    el.innerHTML=ahorros.map(a=>{
      const p=a.meta?Math.min(100,(a.actual/a.meta)*100):0;
      return `<div class="item">
        <b>${a.nombre}</b><div class="meta">${fmt(a.actual)} / ${fmt(a.meta)}</div>
        <div style="background:#eef0f6;height:8px;border-radius:6px;margin-top:6px">
          <div style="width:${p.toFixed(1)}%;height:100%;background:#6c5ce7;border-radius:6px"></div>
        </div>
      </div>`;
    }).join("");
  }

  renderHistorial(){
    const el=document.getElementById("tablaHistorial"); if(!el) return;
    const mesesNombres = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 
                         'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    const mesesOrdenados = Object.keys(this.data).sort((a, b) => parseInt(b) - parseInt(a)); // Más recientes primero
    
    const rows = mesesOrdenados.map(m=>{
      const d=this.data[m];
      const ing=d.ingresos.reduce((s,x)=>s+(x.monto||0),0);
      const gas=d.gastosFijos.reduce((s,x)=>s+(x.monto||0),0)
              + d.tarjetas.reduce((s,x)=>s+(x.cuotaMensual||0),0)
              + d.creditos.reduce((s,x)=>s+(x.cuotaMensual||0),0)
              + d.gastosCompras.reduce((s,x)=>s+(x.monto||0),0);
      const bal=ing-gas; const p=ing?((bal/ing)*100).toFixed(1):0;
      const mesNombre = mesesNombres[parseInt(m)];
      return `<tr><td>${mesNombre}</td><td>${fmt(ing)}</td><td>${fmt(gas)}</td>
        <td style="color:${bal>=0?"#00b894":"#ff6b6b"}">${fmt(bal)}</td><td>${p}%</td></tr>`;
    }).join("");
    
    el.innerHTML=`<div style="overflow:auto">
      <table><thead><tr><th>Mes</th><th>Ingresos</th><th>Gastos</th><th>Balance</th><th>% Ahorro</th></tr></thead><tbody>${rows}</tbody></table>
    </div>`;
  }

  renderConsejos(ing,gas){
    const el=document.getElementById("recomendaciones"); if(!el) return;
    const libre=ing-gas; const p=ing?(libre/ing)*100:0; const list=[];
    if(libre<0) list.push({t:"🚨 Gastos Excesivos",d:"Tus gastos superan tus ingresos. Recorta no esenciales."});
    if(p<10) list.push({t:"⚠️ Mejora tu ahorro",d:`Estás ahorrando ${p.toFixed(1)}%. Apunta al 20%.`});
    list.push({t:"📊 50/30/20",d:"50% necesidades, 30% gustos, 20% ahorro/inversión."});
    list.push({t:"💳 Tarjetas",d:"Paga total para evitar intereses."});
    el.innerHTML=list.map(c=>`<div class="item"><b>${c.t}</b><div class="meta">${c.d}</div></div>`).join("");
  }

  /* CRUD y modal */
  openForm(tipo,item=null){
    const f=(name,type,label,value,extra="")=>(
      `<div class="field"><label>${label}</label><input data-normalize="coma" type="${type}" id="f_${name}" value="${value??""}" ${extra}></div>`
    );
    let title="Formulario", fields="";
    if(tipo==="ingreso"){
      title="Nuevo Ingreso";
      fields= f("nombre","text","Nombre","")
            + f("monto","number","Monto","","step='1' min='0'")
            + f("fecha","text","Día del mes","01","pattern='[0-3][0-9]' maxlength='2'");
    }else if(tipo==="fijo"){
      title="Nuevo Gasto Fijo";
      fields= f("nombre","text","Nombre","")
            + f("monto","number","Monto","","step='1' min='0'")
            + f("fecha","text","Día del mes","01","pattern='[0-3][0-9]' maxlength='2'");
    }else if(tipo==="compra"){
      title="Nueva Compra";
      fields= f("nombre","text","Descripción","")
            + f("monto","number","Monto","","step='1' min='0'")
            + f("fecha","text","Día del mes","01","pattern='[0-3][0-9]' maxlength='2'");
    }else if(tipo==="ahorro"){
      title="Nueva Meta de Ahorro";
      fields= f("nombre","text","Nombre","")
            + f("meta","number","Meta","","step='1' min='0'")
            + f("actual","number","Actual","0","step='1' min='0'")
            + f("fecha","text","Día del mes","01","pattern='[0-3][0-9]' maxlength='2'");
    }else if(tipo==="tarjeta"){
      title="Nueva Tarjeta";
      fields= f("nombre","text","Nombre","")
            + f("montoTotal","number","Monto total","","step='1' min='1'")
            + f("numeroCuotas","number","Cuotas","","step='1' min='1'")
            + f("cuotasPagadas","number","Pagadas","0","step='1' min='0'")
            + f("tasa","text","Tasa mensual % (coma, ej: 1,85)","1,85","inputmode='decimal' pattern='^\\d+(,\\d{1,3})?$'")
            + f("manejo","number","Cuota de manejo mensual","0","step='1' min='0'");
    }else if(tipo==="credito"){
      title="Nuevo Crédito";
      fields= f("nombre","text","Nombre","")
            + f("montoTotal","number","Monto total","","step='1' min='1'")
            + f("numeroCuotas","number","Cuotas","","step='1' min='1'")
            + f("cuotasPagadas","number","Pagadas","0","step='1' min='0'")
            + f("tasa","text","Tasa mensual % (coma, ej: 1,85)","1,85","inputmode='decimal' pattern='^\\d+(,\\d{1,3})?$'")
            + f("aval","text","Aval % sobre capital (coma, ej: 12,00)","0,00","inputmode='decimal'")
            + f("ivaAval","text","IVA del aval % (coma, ej: 19,00)","0,00","inputmode='decimal'");
    }
    this.showModal(title, fields, (vals)=>{
      const d=this.mesData;
      const n=(x)=>Number(x||0);
      const pct=(x)=>this.rateFromInput(x);

      if(tipo==="ingreso"){
        d.ingresos.push({id:this.uid(),nombre:vals.nombre,monto:n(vals.monto),fecha:vals.fecha});
      }else if(tipo==="fijo"){
        d.gastosFijos.push({id:this.uid(),nombre:vals.nombre,monto:n(vals.monto),fecha:vals.fecha,paid:false});
      }else if(tipo==="compra"){
        d.gastosCompras.push({id:this.uid(),nombre:vals.nombre,monto:n(vals.monto),fecha:vals.fecha,paid:false});
      }else if(tipo==="ahorro"){
        d.ahorros.push({id:this.uid(),nombre:vals.nombre,meta:n(vals.meta),actual:n(vals.actual),fecha:vals.fecha,mensual:0});
      }else if(tipo==="tarjeta"){
        const tasa=pct(vals.tasa);
        if(!(tasa>=0 && tasa<=0.5)) { this.toast("Tasa inválida (usa coma, ≤50%)"); return; }
        const M=n(vals.montoTotal), cu=parseInt(vals.numeroCuotas||0), pag=parseInt(vals.cuotasPagadas||0);
        const cuota=this.cuota(M,tasa,cu);
        d.tarjetas.push({id:this.uid(),nombre:vals.nombre,montoTotal:M,numeroCuotas:cu,cuotasPagadas:pag,tasaMensual:tasa,cuotaMensual:cuota,manejoMensual:n(vals.manejo),fecha:"01",paid:false});
      }else if(tipo==="credito"){
        const tasa=pct(vals.tasa), aval=pct(vals.aval||"0"), iva=pct(vals.ivaAval||"0");
        if(!(tasa>=0 && tasa<=0.5)) { this.toast("Tasa inválida (usa coma, ≤50%)"); return; }
        if(aval<0||aval>1){ this.toast("Aval fuera de rango (0%—100%)"); return; }
        if(iva<0||iva>1){ this.toast("IVA aval fuera de rango (0%—100%)"); return; }
        const M=n(vals.montoTotal), cu=parseInt(vals.numeroCuotas||0), pag=parseInt(vals.cuotasPagadas||0);
        const cuota=this.cuota(M,tasa,cu,aval,iva);
        d.creditos.push({id:this.uid(),nombre:vals.nombre,montoTotal:M,numeroCuotas:cu,cuotasPagadas:pag,tasaMensual:tasa,avalPct:aval,ivaAvalPct:iva,cuotaMensual:cuota,fecha:"01",paid:false});
      }
      this.save(); this.renderAll(); this.toast("Guardado");
    });
  }

  edit(key,id){
    const list=this.mesData[key]; const it=list.find(x=>x.id===id); if(!it) return;
    const isDeuda=(key==="tarjetas"||key==="creditos");
    const f=(name,type,label,value,extra="")=>(
      `<div class="field"><label>${label}</label><input data-normalize="coma" type="${type}" id="f_${name}" value="${value??""}" ${extra}></div>`
    );
    let title="Editar", fields="";
    if(!isDeuda && key!=="ahorros"){
      fields= f("nombre","text","Nombre",it.nombre)
            + f("monto","number","Monto",it.monto,"step='1' min='0'")
            + f("fecha","text","Día del mes",it.fecha||"01","pattern='[0-3][0-9]' maxlength='2'");
    }else if(key==="ahorros"){
      title="Editar Meta";
      fields= f("nombre","text","Nombre",it.nombre)
            + f("meta","number","Meta",it.meta,"step='1' min='0'")
            + f("actual","number","Actual",it.actual,"step='1' min='0'");
    }else if(key==="tarjetas"){
      title="Editar Tarjeta";
      fields= f("nombre","text","Nombre",it.nombre)
            + f("montoTotal","number","Monto total",it.montoTotal,"step='1' min='1'")
            + f("numeroCuotas","number","Cuotas",it.numeroCuotas,"step='1' min='1'")
            + f("cuotasPagadas","number","Pagadas",it.cuotasPagadas||0,"step='1' min='0'")
            + f("tasa","text","Tasa mensual % (coma)",formatPctComma(it.tasaMensual),"inputmode='decimal'")
            + f("manejo","number","Cuota de manejo mensual",(it.manejoMensual||0),"step='1' min='0'");
    }else if(key==="creditos"){
      title="Editar Crédito";
      fields= f("nombre","text","Nombre",it.nombre)
            + f("montoTotal","number","Monto total",it.montoTotal,"step='1' min='1'")
            + f("numeroCuotas","number","Cuotas",it.numeroCuotas,"step='1' min='1'")
            + f("cuotasPagadas","number","Pagadas",it.cuotasPagadas||0,"step='1' min='0'")
            + f("tasa","text","Tasa mensual % (coma)",formatPctComma(it.tasaMensual),"inputmode='decimal'")
            + f("aval","text","Aval %",it.avalPct?formatPctComma(it.avalPct):"0,00","inputmode='decimal'")
            + f("ivaAval","text","IVA aval %",it.ivaAvalPct?formatPctComma(it.ivaAvalPct):"0,00","inputmode='decimal'");
    }

    this.showModal(title, fields, (vals)=>{
      const n=(x)=>Number(x||0), pct=(x)=>this.rateFromInput(x);
      if(!isDeuda && key!=="ahorros"){
        Object.assign(it,{nombre:vals.nombre,monto:n(vals.monto),fecha:vals.fecha});
      }else if(key==="ahorros"){
        Object.assign(it,{nombre:vals.nombre,meta:n(vals.meta),actual:n(vals.actual)});
      }else if(key==="tarjetas"){
        const tasa=pct(vals.tasa); if(!(tasa>=0 && tasa<=0.5)){ this.toast("Tasa inválida (≤50%)"); return; }
        const M=n(vals.montoTotal), cu=parseInt(vals.numeroCuotas||0), pag=parseInt(vals.cuotasPagadas||0);
        Object.assign(it,{nombre:vals.nombre,montoTotal:M,numeroCuotas:cu,cuotasPagadas:pag,tasaMensual:tasa,cuotaMensual:this.cuota(M,tasa,cu),manejoMensual:n(vals.manejo)});
      }else if(key==="creditos"){
        const tasa=pct(vals.tasa), aval=pct(vals.aval||"0"), iva=pct(vals.ivaAval||"0");
        if(!(tasa>=0 && tasa<=0.5)){ this.toast("Tasa inválida (≤50%)"); return; }
        if(aval<0||aval>1){ this.toast("Aval fuera de rango (0%—100%)"); return; }
        if(iva<0||iva>1){ this.toast("IVA aval fuera de rango (0%—100%)"); return; }
        const M=n(vals.montoTotal), cu=parseInt(vals.numeroCuotas||0), pag=parseInt(vals.cuotasPagadas||0);
        Object.assign(it,{nombre:vals.nombre,montoTotal:M,numeroCuotas:cu,cuotasPagadas:pag,tasaMensual:tasa,avalPct:aval,ivaAvalPct:iva,cuotaMensual:this.cuota(M,tasa,cu,aval,iva)});
      }
      this.save(); this.renderAll(); this.toast("Actualizado");
    });
  }

  del(key,id){
    if(!confirm("¿Eliminar registro?")) return;
    this.data[this.mes][key]=(this.data[this.mes][key]||[]).filter(x=>x.id!==id);
    this.save(); this.renderAll(); this.toast("Eliminado");
  }

  togglePaid(key,id){
    const list=this.mesData[key]; const it=list.find(x=>x.id===id); if(!it) return;
    it.paid = !it.paid;
    // Si se marca como pagado y es tarjeta/crédito, aumentar cuotas pagadas si es apropiado
    if((key==="tarjetas"||key==="creditos") && it.cuotasPagadas < it.numeroCuotas && it.paid){
      it.cuotasPagadas = Math.min(it.numeroCuotas, (it.cuotasPagadas||0) + 1);
    }
    this.save(); this.renderAll(); this.toast(it.paid?"Marcado como pagado":"Desmarcado");
  }

  addAhorroMonto(id){
    const a=this.mesData.ahorros.find(x=>x.id===id); if(!a) return;
    const m=prompt("¿Cuánto agregar?","0"); const n=Number(m);
    if(n>0){ 
      a.actual+=n; 
      // Agregar al monto mensual para descontar del disponible
      a.mensual = (a.mensual || 0) + n;
      this.save(); 
      this.renderAll(); 
      this.toast("Ahorro agregado"); 
    }
  }

  /* Modal management */
  showModal(title, innerHtml, onSubmit){
    const modal=this.btns.modal, form=this.btns.modalForm, titleEl=this.btns.modalTitle;
    titleEl.textContent=title;
    form.innerHTML= innerHtml + `
      <div class="actions" style="margin-top:10px">
        <button type="submit" class="pill primary">Guardar</button>
        <button type="button" class="pill" id="cancelModal">Cancelar</button>
      </div>`;
    modal.classList.remove("hidden"); modal.setAttribute("aria-hidden","false");
    // cancel handler
    document.getElementById("cancelModal").onclick = ()=> this.closeModal();
    form.onsubmit = (e)=>{
      e.preventDefault();
      const vals={};
      [...form.querySelectorAll("input")].forEach(inp=>{ const id=inp.id.replace(/^f_/,""); vals[id]=inp.value; });
      // close modal before applying changes to avoid "pegado"
      this.closeModal();
      setTimeout(()=>onSubmit(vals),0);
    };
  }
  closeModal(){
    const modal=this.btns.modal, form=this.btns.modalForm;
    if(modal) modal.classList.add("hidden");
    if(modal) modal.setAttribute("aria-hidden","true");
    if(form) form.innerHTML="";
  }

  export(){
    const data={exportado:new Date().toISOString(),mes:this.mes,datos:this.data};
    const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob); const a=document.createElement("a");
    a.href=url; a.download="organizador-financiero.json"; a.click(); URL.revokeObjectURL(url);
  }
  reset(){ if(confirm("¿Borrar datos locales?")){ localStorage.removeItem(this.key); localStorage.removeItem(this.selKey); location.reload(); } }
  toast(m){ const t=this.toastEl; if(!t) return; t.textContent=m; t.classList.add("show"); setTimeout(()=>t.classList.remove("show"),1600); }

  /* ===== PLAN DE AHORRO ===== */
  
  renderPlanAhorro(){
    this.renderConsejosAhorro();
    this.renderLogrosAhorro();
    this.renderResumenProgreso();
    this.renderConsejoDestacado();
  }

  // Aplicar estrategias de ahorro
  aplicarEstrategia(tipo){
    const d = this.mesData;
    const totalIng = d.ingresos.reduce((s,x)=>s+(x.monto||0),0);
    const totalGas = d.gastosFijos.reduce((s,x)=>s+(x.monto||0),0) + 
                     d.tarjetas.reduce((s,x)=>s+(x.cuotaMensual||0)+(x.manejoMensual||0),0) + 
                     d.creditos.reduce((s,x)=>s+(x.cuotaMensual||0),0) + 
                     d.gastosCompras.reduce((s,x)=>s+(x.monto||0),0);

    switch(tipo){
      case '50-30-20':
        const necesidades = totalIng * 0.5;
        const entretenimiento = totalIng * 0.3;
        const ahorroRecomendado = totalIng * 0.2;
        
        let mensaje = `📊 Aplicando regla 50-30-20:\n\n`;
        mensaje += `💰 Ingresos totales: ${fmt(totalIng)}\n`;
        mensaje += `🏠 Necesidades (50%): ${fmt(necesidades)}\n`;
        mensaje += `🎮 Entretenimiento (30%): ${fmt(entretenimiento)}\n`;
        mensaje += `💎 Ahorro recomendado (20%): ${fmt(ahorroRecomendado)}\n\n`;
        
        if(totalGas > necesidades){
          mensaje += `⚠️ Tus gastos básicos (${fmt(totalGas)}) exceden el 50% recomendado. Revisa tus gastos fijos.`;
        } else {
          mensaje += `✅ Tus gastos básicos están dentro del rango. ¡Puedes ahorrar ${fmt(ahorroRecomendado)} este mes!`;
          
          // Crear meta automática si no existe
          const metaExistente = d.ahorros.find(a => a.nombre.includes("50-30-20"));
          if(!metaExistente){
            d.ahorros.push({
              id: this.uid(),
              nombre: "Meta 50-30-20",
              meta: ahorroRecomendado * 12,
              actual: 0,
              fecha: "01"
            });
            this.save();
            mensaje += `\n\n🎯 Se ha creado una nueva meta de ahorro anual.`;
          }
        }
        
        alert(mensaje);
        this.renderAll();
        break;

      case 'automatico':
        const porcentaje = prompt("¿Qué porcentaje de tus ingresos quieres ahorrar automáticamente? (5-30%)", "15");
        if(porcentaje && !isNaN(porcentaje)){
          const pct = Math.max(5, Math.min(30, parseFloat(porcentaje)));
          const montoAuto = totalIng * (pct / 100);
          
          d.ahorros.push({
            id: this.uid(),
            nombre: `Ahorro Automático ${pct}%`,
            meta: montoAuto * 12,
            actual: 0,
            fecha: "01"
          });
          this.save();
          this.renderAll();
          this.toast(`Meta de ahorro automático creada: ${fmt(montoAuto)} mensual`);
        }
        break;

      case 'metas':
        this.openForm("ahorro");
        break;

      case 'emergencia':
        const gastosEsenciales = d.gastosFijos.reduce((s,x)=>s+(x.monto||0),0) + 
                               d.gastosCompras.filter(x=>x.nombre.toLowerCase().includes('mercado') || 
                                                        x.nombre.toLowerCase().includes('comida') ||
                                                        x.nombre.toLowerCase().includes('transporte')).reduce((s,x)=>s+(x.monto||0),0);
        
        const emergencia3 = gastosEsenciales * 3;
        const emergencia6 = gastosEsenciales * 6;
        
        let msg = `🚨 Fondo de Emergencia Recomendado:\n\n`;
        msg += `📊 Gastos esenciales mensuales: ${fmt(gastosEsenciales)}\n\n`;
        msg += `🛡️ Fondo mínimo (3 meses): ${fmt(emergencia3)}\n`;
        msg += `🏆 Fondo ideal (6 meses): ${fmt(emergencia6)}\n\n`;
        
        const crear = confirm(msg + "¿Deseas crear una meta para tu fondo de emergencia?");
        if(crear){
          const metaEmergencia = prompt("Elige tu meta (3 o 6 meses):", "6") === "6" ? emergencia6 : emergencia3;
          d.ahorros.push({
            id: this.uid(),
            nombre: "Fondo de Emergencia",
            meta: metaEmergencia,
            actual: 0,
            fecha: "01"
          });
          this.save();
          this.renderAll();
          this.toast("Meta de emergencia creada exitosamente");
        }
        break;
    }
  }

  // Calculadora de ahorro
  calcularAhorro(){
    const meta = parseFloat(document.getElementById("metaCalculadora").value) || 0;
    const plazo = parseInt(document.getElementById("plazoCalculadora").value) || 1;
    const actual = parseFloat(document.getElementById("actualCalculadora").value) || 0;
    
    if(meta <= 0 || plazo <= 0){
      this.toast("Por favor ingresa valores válidos");
      return;
    }

    const faltante = Math.max(0, meta - actual);
    const mensual = faltante / plazo;
    const porcentajeCompleto = (actual / meta) * 100;
    const mesesRestantes = Math.ceil(faltante / (mensual || 1));
    
    const resultados = document.getElementById("resultadosCalculadora");
    if(!resultados) return;
    
    resultados.innerHTML = `
      <h4>📊 Resultados del Cálculo</h4>
      <div class="result-item">
        <span>Meta objetivo:</span>
        <span class="result-value">${fmt(meta)}</span>
      </div>
      <div class="result-item">
        <span>Ahorro actual:</span>
        <span class="result-value">${fmt(actual)}</span>
      </div>
      <div class="result-item">
        <span>Faltante:</span>
        <span class="result-value">${fmt(faltante)}</span>
      </div>
      <div class="result-item">
        <span>Ahorro mensual necesario:</span>
        <span class="result-value">${fmt(mensual)}</span>
      </div>
      <div class="result-item">
        <span>Progreso actual:</span>
        <span class="result-value">${porcentajeCompleto.toFixed(1)}%</span>
      </div>
      <div class="result-item">
        <span>Tiempo restante:</span>
        <span class="result-value">${mesesRestantes} meses</span>
      </div>
    `;
  }

  // Simulador de crecimiento
  simularCrecimiento(){
    const mensual = parseFloat(document.getElementById("ahorroMensual").value) || 0;
    const meses = parseInt(document.getElementById("periodoSimulador").value) || 12;
    const tasaAnual = parseFloat(document.getElementById("tasaInteres").value) || 0;
    
    if(mensual <= 0 || meses <= 0){
      this.toast("Por favor ingresa valores válidos");
      return;
    }

    const tasaMensual = tasaAnual / 100 / 12;
    let total = 0;
    let sinInteres = 0;
    const resultados = [];

    for(let i = 1; i <= meses; i++){
      sinInteres += mensual;
      if(tasaMensual > 0){
        total = total * (1 + tasaMensual) + mensual;
      } else {
        total = sinInteres;
      }
      
      if(i % 6 === 0 || i === meses){
        resultados.push({mes: i, total: total, sinInteres: sinInteres});
      }
    }

    const intesesGanados = total - sinInteres;
    const grafico = document.getElementById("graficoSimulacion");
    if(!grafico) return;
    
    grafico.innerHTML = `
      <div style="width:100%">
        <h4>📈 Proyección de Ahorro</h4>
        <div style="display:grid;gap:12px;margin:20px 0">
          ${resultados.map(r => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:8px;background:#fff;border-radius:8px">
              <span>Mes ${r.mes}</span>
              <span style="font-weight:700;color:#059669">${fmt(r.total)}</span>
            </div>
          `).join('')}
        </div>
        <div style="background:#e0f2fe;padding:16px;border-radius:8px;margin-top:16px">
          <div style="display:flex;justify-content:space-between;margin-bottom:8px">
            <span>Total ahorrado:</span>
            <strong>${fmt(total)}</strong>
          </div>
          <div style="display:flex;justify-content:space-between;margin-bottom:8px">
            <span>Capital aportado:</span>
            <strong>${fmt(sinInteres)}</strong>
          </div>
          <div style="display:flex;justify-content:space-between;color:#0288d1">
            <span>Intereses ganados:</span>
            <strong>${fmt(intesesGanados)}</strong>
          </div>
        </div>
      </div>
    `;
  }

  // Renderizar consejos personalizados
  renderConsejosAhorro(){
    const el = document.getElementById("consejosAhorro");
    if(!el) return;
    
    const d = this.mesData;
    const totalIng = d.ingresos.reduce((s,x)=>s+(x.monto||0),0);
    const totalGas = d.gastosFijos.reduce((s,x)=>s+(x.monto||0),0) + 
                     d.tarjetas.reduce((s,x)=>s+(x.cuotaMensual||0)+(x.manejoMensual||0),0) + 
                     d.creditos.reduce((s,x)=>s+(x.cuotaMensual||0),0) + 
                     d.gastosCompras.reduce((s,x)=>s+(x.monto||0),0);
    const libre = totalIng - totalGas;
    const porcentajeAhorro = totalIng > 0 ? (libre / totalIng) * 100 : 0;
    
    const consejos = [];
    
    // Consejos basados en el porcentaje de ahorro
    if(porcentajeAhorro < 10){
      consejos.push({
        titulo: "🚨 Mejora tu capacidad de ahorro",
        texto: "Estás ahorrando menos del 10% de tus ingresos. Trata de reducir gastos no esenciales y aumenta gradualmente tu tasa de ahorro hasta llegar al 20%."
      });
    } else if(porcentajeAhorro >= 20){
      consejos.push({
        titulo: "🏆 ¡Excelente disciplina de ahorro!",
        texto: "Estás ahorrando más del 20% de tus ingresos. Considera diversificar tus ahorros en diferentes tipos de inversiones para hacer crecer tu dinero."
      });
    }
    
    // Consejos sobre deudas
    const totalDeudas = d.tarjetas.reduce((s,x)=>s+(x.montoTotal||0),0) + 
                       d.creditos.reduce((s,x)=>s+(x.montoTotal||0),0);
    if(totalDeudas > totalIng * 3){
      consejos.push({
        titulo: "⚠️ Controla tus deudas",
        texto: "Tu nivel de deudas es alto comparado con tus ingresos. Prioriza pagar las deudas con mayor interés y evita adquirir nuevas deudas."
      });
    }
    
    // Consejos generales siempre útiles
    consejos.push({
      titulo: "💡 Automatiza tu ahorro",
      texto: "Configura transferencias automáticas hacia una cuenta de ahorros el mismo día que recibes tu salario. Si no lo ves, no lo gastas."
    });
    
    consejos.push({
      titulo: "📱 Usa la regla de las 24 horas",
      texto: "Antes de hacer compras no planificadas mayores a $50,000, espera 24 horas. Muchas veces el impulso de compra desaparece."
    });
    
    consejos.push({
      titulo: "🎯 Define metas claras",
      texto: "Es más fácil ahorrar cuando tienes un objetivo específico: vacaciones, fondo de emergencia, o una compra importante."
    });
    
    el.innerHTML = `
      <div class="consejos-container">
        ${consejos.map(c => `
          <div class="consejo-item">
            <div class="consejo-title">${c.titulo}</div>
            <div class="consejo-text">${c.texto}</div>
          </div>
        `).join('')}
      </div>
    `;
    
    // Inicializar carrusel
    this.consejoIndex = 0;
    setTimeout(() => this.actualizarConsejoVisible(), 100);
  }

  // Renderizar logros de ahorro
  renderLogrosAhorro(){
    const el = document.getElementById("logrosAhorro");
    if(!el) return;
    
    const d = this.mesData;
    const totalAhorrado = d.ahorros.reduce((s,x)=>s+(x.actual||0),0);
    const metasCompletadas = d.ahorros.filter(a => a.actual >= a.meta).length;
    const totalIng = d.ingresos.reduce((s,x)=>s+(x.monto||0),0);
    const totalGas = d.gastosFijos.reduce((s,x)=>s+(x.monto||0),0) + 
                     d.tarjetas.reduce((s,x)=>s+(x.cuotaMensual||0),0) + 
                     d.creditos.reduce((s,x)=>s+(x.cuotaMensual||0),0) + 
                     d.gastosCompras.reduce((s,x)=>s+(x.monto||0),0);
    const porcentajeAhorro = totalIng > 0 ? ((totalIng - totalGas) / totalIng) * 100 : 0;
    
    const logros = [
      {
        icon: "🌱",
        titulo: "Primer Ahorro",
        descripcion: "Guarda tu primer peso",
        desbloqueado: totalAhorrado > 0
      },
      {
        icon: "💰",
        titulo: "Ahorrador Principiante",
        descripcion: "Ahorra $100,000",
        desbloqueado: totalAhorrado >= 100000
      },
      {
        icon: "🏦",
        titulo: "Ahorrador Intermedio", 
        descripcion: "Ahorra $500,000",
        desbloqueado: totalAhorrado >= 500000
      },
      {
        icon: "💎",
        titulo: "Ahorrador Experto",
        descripcion: "Ahorra $1,000,000",
        desbloqueado: totalAhorrado >= 1000000
      },
      {
        icon: "🎯",
        titulo: "Cumplidor de Metas",
        descripcion: "Completa tu primera meta",
        desbloqueado: metasCompletadas >= 1
      },
      {
        icon: "📊",
        titulo: "Disciplina 20%",
        descripcion: "Ahorra más del 20% de tus ingresos",
        desbloqueado: porcentajeAhorro >= 20
      }
    ];
    
    el.innerHTML = logros.map(logro => `
      <div class="achievement-badge ${logro.desbloqueado ? '' : 'locked'}">
        <div class="achievement-icon">${logro.desbloqueado ? logro.icon : '🔒'}</div>
        <div class="achievement-title">${logro.titulo}</div>
        <div class="achievement-desc">${logro.descripcion}</div>
      </div>
    `).join('');
  }

  // Renderizar resumen de progreso para logros
  renderResumenProgreso(){
    const el = document.getElementById("resumenProgreso");
    if(!el) return;
    
    const d = this.mesData;
    const totalAhorrado = d.ahorros.reduce((s,x)=>s+(x.actual||0),0);
    const metasCompletadas = d.ahorros.filter(a => a.actual >= a.meta).length;
    const totalMetas = d.ahorros.length;
    
    // Calcular logros desbloqueados
    const logrosDesbloqueados = this.calcularLogrosDesbloqueados();
    const totalLogros = 6; // Número total de logros disponibles
    
    el.innerHTML = `
      <h4>🎯 Tu Progreso de Ahorro</h4>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-top:16px">
        <div style="text-align:center">
          <div style="font-size:32px;font-weight:800;color:#fbbf24">${fmt(totalAhorrado)}</div>
          <div style="font-size:14px;opacity:0.9">Total Ahorrado</div>
        </div>
        <div style="text-align:center">
          <div style="font-size:32px;font-weight:800;color:#fbbf24">${metasCompletadas}/${totalMetas}</div>
          <div style="font-size:14px;opacity:0.9">Metas Completadas</div>
        </div>
        <div style="text-align:center">
          <div style="font-size:32px;font-weight:800;color:#fbbf24">${logrosDesbloqueados}/${totalLogros}</div>
          <div style="font-size:14px;opacity:0.9">Logros Desbloqueados</div>
        </div>
      </div>
    `;
  }

  calcularLogrosDesbloqueados(){
    const d = this.mesData;
    const totalAhorrado = d.ahorros.reduce((s,x)=>s+(x.actual||0),0);
    const metasCompletadas = d.ahorros.filter(a => a.actual >= a.meta).length;
    const totalIng = d.ingresos.reduce((s,x)=>s+(x.monto||0),0);
    const totalGas = d.gastosFijos.reduce((s,x)=>s+(x.monto||0),0) + 
                     d.tarjetas.reduce((s,x)=>s+(x.cuotaMensual||0),0) + 
                     d.creditos.reduce((s,x)=>s+(x.cuotaMensual||0),0) + 
                     d.gastosCompras.reduce((s,x)=>s+(x.monto||0),0);
    const porcentajeAhorro = totalIng > 0 ? ((totalIng - totalGas) / totalIng) * 100 : 0;
    
    let desbloqueados = 0;
    if(totalAhorrado > 0) desbloqueados++;
    if(totalAhorrado >= 100000) desbloqueados++;
    if(totalAhorrado >= 500000) desbloqueados++;
    if(totalAhorrado >= 1000000) desbloqueados++;
    if(metasCompletadas >= 1) desbloqueados++;
    if(porcentajeAhorro >= 20) desbloqueados++;
    
    return desbloqueados;
  }

  // Renderizar consejo destacado
  renderConsejoDestacado(){
    const el = document.getElementById("consejoDestacado");
    if(!el) return;
    
    const d = this.mesData;
    const totalIng = d.ingresos.reduce((s,x)=>s+(x.monto||0),0);
    const totalGas = d.gastosFijos.reduce((s,x)=>s+(x.monto||0),0) + 
                     d.tarjetas.reduce((s,x)=>s+(x.cuotaMensual||0)+(x.manejoMensual||0),0) + 
                     d.creditos.reduce((s,x)=>s+(x.cuotaMensual||0),0) + 
                     d.gastosCompras.reduce((s,x)=>s+(x.monto||0),0);
    const libre = totalIng - totalGas;
    const porcentajeAhorro = totalIng > 0 ? (libre / totalIng) * 100 : 0;
    
    let consejo = {};
    if(porcentajeAhorro < 5){
      consejo = {
        titulo: "🚨 Prioridad: Crear Capacidad de Ahorro",
        texto: "Tu capacidad de ahorro es muy baja. Comienza identificando gastos no esenciales que puedas reducir gradualmente."
      };
    } else if(porcentajeAhorro < 15){
      consejo = {
        titulo: "📈 Aumenta tu Tasa de Ahorro",
        texto: "¡Buen comienzo! Trata de incrementar tu ahorro al 15-20% aplicando la regla 50-30-20."
      };
    } else {
      consejo = {
        titulo: "🏆 ¡Excelente Disciplina!",
        texto: "Tienes una gran capacidad de ahorro. Considera diversificar en inversiones para hacer crecer tu dinero."
      };
    }
    
    el.innerHTML = `
      <h4>${consejo.titulo}</h4>
      <p style="margin:12px 0 0 0;font-size:16px;opacity:0.95">${consejo.texto}</p>
    `;
  }

  // Carrusel de consejos
  consejoIndex = 0;
  
  anteriorConsejo(){
    this.consejoIndex = Math.max(0, this.consejoIndex - 1);
    this.actualizarConsejoVisible();
  }
  
  siguienteConsejo(){
    const totalConsejos = document.querySelectorAll('#consejosAhorro .consejo-item').length;
    this.consejoIndex = Math.min(totalConsejos - 1, this.consejoIndex + 1);
    this.actualizarConsejoVisible();
  }
  
  actualizarConsejoVisible(){
    const consejos = document.querySelectorAll('#consejosAhorro .consejo-item');
    consejos.forEach((consejo, index) => {
      consejo.style.display = index === this.consejoIndex ? 'block' : 'none';
    });
  }

  // Calculadoras rápidas
  analisisRapido(){
    const d = this.mesData;
    const totalIng = d.ingresos.reduce((s,x)=>s+(x.monto||0),0);
    const totalGas = d.gastosFijos.reduce((s,x)=>s+(x.monto||0),0) + 
                     d.tarjetas.reduce((s,x)=>s+(x.cuotaMensual||0)+(x.manejoMensual||0),0) + 
                     d.creditos.reduce((s,x)=>s+(x.cuotaMensual||0),0) + 
                     d.gastosCompras.reduce((s,x)=>s+(x.monto||0),0);
    const libre = totalIng - totalGas;
    const porcentajeAhorro = totalIng > 0 ? (libre / totalIng) * 100 : 0;
    
    const resultado = document.getElementById("analisisRapidoResultado");
    if(!resultado) return;
    
    let status = "🔴 Crítico";
    let color = "#ef4444";
    if(porcentajeAhorro >= 5) { status = "🟡 Mejorable"; color = "#f59e0b"; }
    if(porcentajeAhorro >= 15) { status = "🟢 Bueno"; color = "#10b981"; }
    if(porcentajeAhorro >= 20) { status = "🏆 Excelente"; color = "#8b5cf6"; }
    
    resultado.innerHTML = `
      <div style="background:${color}15;border:1px solid ${color}40;padding:16px;border-radius:12px;margin-top:16px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div>
            <div style="font-weight:600;color:${color}">${status}</div>
            <div style="font-size:14px;color:#6b7280;margin-top:4px">Capacidad de ahorro: ${porcentajeAhorro.toFixed(1)}%</div>
          </div>
          <div style="font-size:24px;font-weight:800;color:${color}">${fmt(libre)}</div>
        </div>
      </div>
    `;
  }

  calcularEmergencia(){
    const d = this.mesData;
    const gastosEsenciales = d.gastosFijos.reduce((s,x)=>s+(x.monto||0),0);
    
    const resultado = document.getElementById("analisisRapidoResultado");
    if(!resultado) return;
    
    const emergencia3 = gastosEsenciales * 3;
    const emergencia6 = gastosEsenciales * 6;
    
    resultado.innerHTML = `
      <div style="background:#e0f2fe;border:1px solid #0284c7;padding:16px;border-radius:12px;margin-top:16px">
        <h4 style="margin:0 0 12px 0;color:#0369a1">🚨 Fondo de Emergencia</h4>
        <div style="display:flex;justify-content:space-between;margin-bottom:8px">
          <span>Mínimo (3 meses):</span>
          <strong style="color:#0369a1">${fmt(emergencia3)}</strong>
        </div>
        <div style="display:flex;justify-content:space-between">
          <span>Ideal (6 meses):</span>
          <strong style="color:#0369a1">${fmt(emergencia6)}</strong>
        </div>
      </div>
    `;
  }

  optimizarGastos(){
    const d = this.mesData;
    const totalIng = d.ingresos.reduce((s,x)=>s+(x.monto||0),0);
    const gastosFijos = d.gastosFijos.reduce((s,x)=>s+(x.monto||0),0);
    const gastosCompras = d.gastosCompras.reduce((s,x)=>s+(x.monto||0),0);
    
    const resultado = document.getElementById("analisisRapidoResultado");
    if(!resultado) return;
    
    const optimizaciones = [];
    
    if(gastosFijos > totalIng * 0.6){
      optimizaciones.push("⚠️ Gastos fijos muy altos (>60% ingresos)");
    }
    if(gastosCompras > totalIng * 0.25){
      optimizaciones.push("🛒 Gastos variables elevados (>25% ingresos)");
    }
    if(optimizaciones.length === 0){
      optimizaciones.push("✅ Distribución de gastos saludable");
    }
    
    resultado.innerHTML = `
      <div style="background:#f0fdf4;border:1px solid #22c55e;padding:16px;border-radius:12px;margin-top:16px">
        <h4 style="margin:0 0 12px 0;color:#166534">💡 Optimización de Gastos</h4>
        ${optimizaciones.map(opt => `<div style="margin:4px 0;color:#15803d">${opt}</div>`).join('')}
      </div>
    `;
  }

  // Escenarios de simulación
  escenarioConservador(){
    document.getElementById("ahorroMensual").value = "150000";
    document.getElementById("periodoSimulador").value = "36";
    document.getElementById("tasaInteres").value = "3";
    this.simularCrecimiento();
  }

  escenarioModerado(){
    document.getElementById("ahorroMensual").value = "200000";
    document.getElementById("periodoSimulador").value = "24";
    document.getElementById("tasaInteres").value = "7";
    this.simularCrecimiento();
  }

  escenarioAgresivo(){
    document.getElementById("ahorroMensual").value = "300000";
    document.getElementById("periodoSimulador").value = "18";
    document.getElementById("tasaInteres").value = "12";
    this.simularCrecimiento();
  }
}

window.app = new Finanzas();
