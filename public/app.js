document.addEventListener('DOMContentLoaded', () => {
  // Elements
  const btnOpenConfig = document.getElementById('btnOpenConfig');
  const btnCloseConfig = document.getElementById('btnCloseConfig');
  const modalConfig = document.getElementById('modalConfig');
  const btnSalvarKey = document.getElementById('btnSalvarKey');
  const inputGeminiKey = document.getElementById('inputGeminiKey');
  const geminiStatusText = document.getElementById('geminiStatusText');

  const inputPrint = document.getElementById('inputPrintEquipamentos');
  const dropzone = document.getElementById('dropzone');
  const dropzoneEmpty = document.getElementById('dropzoneEmpty');
  const dropzoneLoading = document.getElementById('dropzoneLoading');
  const dropzonePreview = document.getElementById('dropzonePreview');
  const previewImg = document.getElementById('previewImg');
  const previewFileName = document.getElementById('previewFileName');
  const btnTrocarPrint = document.getElementById('btnTrocarPrint');

  const projectForm = document.getElementById('projectForm');
  const btnSubmit = document.getElementById('btnSubmit');

  const fileConta = document.getElementById('fileConta');
  const nameConta = document.getElementById('nameConta');
  const fileDoc = document.getElementById('fileDoc');
  const nameDoc = document.getElementById('nameDoc');
  const fileProc = document.getElementById('fileProc');
  const nameProc = document.getElementById('nameProc');

  const dispPotenciaTotal = document.getElementById('dispPotenciaTotal');
  const dispQtdModulos = document.getElementById('dispQtdModulos');
  const dispInversor = document.getElementById('dispInversor');

  const modalSucesso = document.getElementById('modalSucesso');
  const sucessoCliente = document.getElementById('sucessoCliente');
  const sucessoLinkTrello = document.getElementById('sucessoLinkTrello');

  let activeGeminiKey = localStorage.getItem('B2_GEMINI_KEY') || '';
  let selectedPrintFile = null;

  // 1. Checa status da chave no backend
  async function checkConfig() {
    try {
      const res = await fetch('/api/config');
      const data = await res.json();
      if (data.hasGeminiKey || activeGeminiKey) {
        geminiStatusText.textContent = 'IA Ativa';
        geminiStatusText.parentElement.classList.replace('text-slate-300', 'text-amber-400');
      } else {
        geminiStatusText.textContent = 'Configurar IA';
      }
    } catch (e) {}
  }
  checkConfig();

  // Config Modal
  btnOpenConfig.onclick = () => {
    inputGeminiKey.value = activeGeminiKey;
    modalConfig.classList.remove('hidden');
  };
  btnCloseConfig.onclick = () => modalConfig.classList.add('hidden');
  modalConfig.onclick = (e) => {
    if (e.target === modalConfig) modalConfig.classList.add('hidden');
  };

  btnSalvarKey.onclick = async () => {
    const key = inputGeminiKey.value.trim();
    if (!key) return alert('Por favor, digite a chave do Gemini.');

    try {
      btnSalvarKey.disabled = true;
      btnSalvarKey.textContent = 'Salvando...';
      const res = await fetch('/api/save-gemini-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: key })
      });
      const data = await res.json();
      if (data.success) {
        activeGeminiKey = key;
        localStorage.setItem('B2_GEMINI_KEY', key);
        modalConfig.classList.add('hidden');
        checkConfig();
        alert('Chave do Gemini salva com sucesso!');
      } else {
        alert(data.error || 'Erro ao salvar chave.');
      }
    } catch (err) {
      alert('Erro de conexão ao salvar.');
    } finally {
      btnSalvarKey.disabled = false;
      btnSalvarKey.textContent = 'Salvar Chave';
    }
  };

  // 2. Manipulação de Arquivos Opcionais
  fileConta.onchange = () => {
    if (fileConta.files[0]) nameConta.textContent = fileConta.files[0].name.slice(0, 18) + '...';
  };
  fileDoc.onchange = () => {
    if (fileDoc.files[0]) nameDoc.textContent = fileDoc.files[0].name.slice(0, 18) + '...';
  };
  fileProc.onchange = () => {
    if (fileProc.files[0]) nameProc.textContent = fileProc.files[0].name.slice(0, 18) + '...';
  };

  // 3. Upload & Análise Automática do Print dos Equipamentos
  inputPrint.onchange = (e) => {
    const file = e.target.files[0];
    if (file) {
      handlePrintUpload(file);
    }
  };

  btnTrocarPrint.onclick = (e) => {
    e.stopPropagation();
    inputPrint.value = '';
    selectedPrintFile = null;
    dropzonePreview.classList.add('hidden');
    dropzoneEmpty.classList.remove('hidden');
  };

  async function handlePrintUpload(file) {
    selectedPrintFile = file;
    dropzoneEmpty.classList.add('hidden');
    dropzoneLoading.classList.remove('hidden');

    // Preview
    const reader = new FileReader();
    reader.onload = (e) => {
      previewImg.src = e.target.result;
      previewFileName.textContent = file.name;
    };
    reader.readAsDataURL(file);

    try {
      const formData = new FormData();
      formData.append('equipmentImage', file);
      if (activeGeminiKey) {
        formData.append('apiKey', activeGeminiKey);
      }

      const res = await fetch('/api/analyze-equipment', {
        method: 'POST',
        body: formData
      });

      const result = await res.json();
      dropzoneLoading.classList.add('hidden');
      dropzonePreview.classList.remove('hidden');

      if (result.success && result.data) {
        const d = result.data;
        // Preenche campos de Módulos
        if (d.modulos) {
          document.getElementById('fabModulos').value = d.modulos.fabricante || '';
          document.getElementById('qtdModulos').value = d.modulos.quantidade || '';
          document.getElementById('potModuloWp').value = d.modulos.potenciaUnitWp || '';
          document.getElementById('modModulos').value = d.modulos.modelo || '';
        }

        // Preenche campos de Inversores
        if (d.inversor) {
          document.getElementById('fabInversor').value = d.inversor.fabricante || '';
          document.getElementById('qtdInversor').value = d.inversor.quantidade || '1';
          document.getElementById('potInversorKw').value = d.inversor.potenciaKw || '';
          document.getElementById('modInversor').value = d.inversor.modelo || '';
        }

        // Totais e Sugestões
        if (d.potenciaTotalKwp) {
          document.getElementById('potenciaTotalKwp').value = d.potenciaTotalKwp;
        } else if (d.modulos?.quantidade && d.modulos?.potenciaUnitWp) {
          const kwp = (d.modulos.quantidade * d.modulos.potenciaUnitWp) / 1000;
          document.getElementById('potenciaTotalKwp').value = kwp.toFixed(2);
        }

        if (d.tipoFaseSugerida) {
          const radios = document.getElementsByName('tipoLigacao');
          for (const r of radios) {
            if (r.value.toLowerCase() === d.tipoFaseSugerida.toLowerCase()) {
              r.checked = true;
            }
          }
        }

        if (d.disjuntorSugerido) {
          const selDisjuntor = document.getElementById('disjuntor');
          for (let i = 0; i < selDisjuntor.options.length; i++) {
            if (selDisjuntor.options[i].value.includes(d.disjuntorSugerido)) {
              selDisjuntor.selectedIndex = i;
              break;
            }
          }
        }

        if (d.observacoes) {
          document.getElementById('obsEquipamentos').value = d.observacoes;
        }

        updateDisplayBadges();
      } else {
        if (result.error && result.error.includes('Chave do Gemini não configurada')) {
          modalConfig.classList.remove('hidden');
        } else {
          alert(result.error || 'Não foi possível ler os dados do print.');
        }
      }
    } catch (err) {
      dropzoneLoading.classList.add('hidden');
      dropzonePreview.classList.remove('hidden');
      alert('Erro na análise da imagem: ' + err.message);
    }
  }

  // Atualiza os badges visuais em tempo real
  function updateDisplayBadges() {
    const kwp = document.getElementById('potenciaTotalKwp').value;
    const qtdM = document.getElementById('qtdModulos').value;
    const fabM = document.getElementById('fabModulos').value;
    const potM = document.getElementById('potModuloWp').value;
    const invF = document.getElementById('fabInversor').value;
    const invK = document.getElementById('potInversorKw').value;

    dispPotenciaTotal.textContent = kwp ? `${kwp} kWp` : '—';
    dispQtdModulos.textContent = qtdM ? `${qtdM}x ${fabM || 'Mód.'} ${potM ? potM + 'W' : ''}` : '—';
    dispInversor.textContent = invF ? `${invF} ${invK ? invK + ' kW' : ''}` : '—';
  }

  // Eventos para atualização manual
  ['potenciaTotalKwp', 'qtdModulos', 'fabModulos', 'potModuloWp', 'fabInversor', 'potInversorKw'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', updateDisplayBadges);
  });

  // Toggle Manual
  document.getElementById('btnToggleManual').onclick = () => {
    const el = document.getElementById('camposTecnicosDetalhes');
    el.scrollIntoView({ behavior: 'smooth' });
    document.getElementById('fabModulos').focus();
  };

  // 4. Envio do Formulário Completo
  projectForm.onsubmit = async (e) => {
    e.preventDefault();

    const nomeCliente = document.getElementById('nomeCliente').value.trim();
    const cpfCnpj = document.getElementById('cpfCnpj').value.trim();
    const uc = document.getElementById('uc').value.trim();

    if (!nomeCliente) return alert('Por favor, informe o nome do cliente.');
    if (!cpfCnpj) return alert('Por favor, informe o CPF ou CNPJ.');
    if (!uc) return alert('Por favor, informe o número da Instalação (UC).');

    try {
      btnSubmit.disabled = true;
      btnSubmit.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i><span>ENVIANDO PARA A ENGENHARIA...</span>`;

      const formData = new FormData();
      formData.append('tipoSolicitacao', document.querySelector('input[name="tipoSolicitacao"]:checked')?.value || 'solar');
      formData.append('nomeCliente', nomeCliente);
      formData.append('cpfCnpj', cpfCnpj);
      formData.append('telefone', document.getElementById('telefone').value);
      formData.append('municipio', document.getElementById('municipio').value);
      formData.append('endereco', document.getElementById('endereco').value);
      formData.append('uc', uc);
      formData.append('tipoLigacao', document.querySelector('input[name="tipoLigacao"]:checked')?.value || 'Monofásico');
      formData.append('disjuntor', document.getElementById('disjuntor').value);
      formData.append('vendedor', document.getElementById('vendedor').value);

      // Equipamentos
      formData.append('fabModulos', document.getElementById('fabModulos').value);
      formData.append('modModulos', document.getElementById('modModulos').value);
      formData.append('qtdModulos', document.getElementById('qtdModulos').value);
      formData.append('potModuloWp', document.getElementById('potModuloWp').value);

      formData.append('fabInversor', document.getElementById('fabInversor').value);
      formData.append('modInversor', document.getElementById('modInversor').value);
      formData.append('qtdInversor', document.getElementById('qtdInversor').value);
      formData.append('potInversorKw', document.getElementById('potInversorKw').value);

      formData.append('potenciaTotalKwp', document.getElementById('potenciaTotalKwp').value);
      formData.append('tipoCobertura', document.getElementById('tipoCobertura').value);
      formData.append('observacoes', document.getElementById('obsEquipamentos').value);

      // Arquivos
      if (selectedPrintFile) formData.append('printEquipamentos', selectedPrintFile);
      if (fileConta.files[0]) formData.append('contaEnergia', fileConta.files[0]);
      if (fileDoc.files[0]) formData.append('docPessoal', fileDoc.files[0]);
      if (fileProc.files[0]) formData.append('procuracao', fileProc.files[0]);

      const res = await fetch('/api/submit-project', {
        method: 'POST',
        body: formData
      });

      const data = await res.json();

      if (data.success) {
        sucessoCliente.textContent = data.cardTitle;
        sucessoLinkTrello.href = data.cardUrl;
        modalSucesso.classList.remove('hidden');
      } else {
        alert(data.error || 'Ocorreu um erro ao enviar o projeto.');
      }
    } catch (err) {
      alert('Erro de conexão ao enviar o projeto: ' + err.message);
    } finally {
      btnSubmit.disabled = false;
      btnSubmit.innerHTML = `<i class="fa-solid fa-paper-plane"></i><span>ENVIAR PROJETO PARA ENGENHARIA</span>`;
    }
  };
});
