const app = document.querySelector('#app');
let stream;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const btn = (acao, id, rotulo, tipo = 'outline') => `<button type="button" class="btn btn-${tipo} btn-sm" data-acao="${acao}" data-id="${id}">${rotulo}</button>`;
const campo = (nome, tipo, rotulo, extra = 'required') => `<input name="${nome}" type="${tipo}" placeholder="${rotulo}" aria-label="${rotulo}" ${extra}>`;

async function api(rota, method = 'GET', body) {
  const token = localStorage.token;
  const r = await fetch(API_URL + rota, {
    method, body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
  }).catch(() => { throw new Error('Sem conexão com o servidor.'); });
  const dados = r.status === 204 ? null : await r.json();
  if (!r.ok) {
    if (r.status === 401 && token) { localStorage.clear(); location.hash = 'login'; }
    throw new Error(dados.erro);
  }
  return dados;
}

const msg = (m) => `<div class="card"><p>${esc(m.texto)}</p><div class="btn-row">
  ${btn('falar', m.id, 'Ouvir', 'primary')}${btn('favoritar', m.id, m.favorita ? '★ Favorita' : '☆ Favoritar')}
  ${btn('editarMsg', m.id, 'Editar')}${btn('excluirMsg', m.id, 'Excluir', 'danger')}</div></div>`;
let itens = [];

const telas = {
  login: () => `<h1 class="page">Entrar</h1><form data-form="login">${campo('email', 'email', 'E-mail')}${campo('senha', 'password', 'Senha')}
    <button class="btn btn-primary">Entrar</button></form><p><a href="#cadastro">Criar conta</a></p>`,
  cadastro: () => `<h1 class="page">Criar conta</h1><form data-form="cadastro">${campo('nome', 'text', 'Nome')}${campo('email', 'email', 'E-mail')}
    ${campo('senha', 'password', 'Senha (mínimo 6)', 'required minlength="6"')}<button class="btn btn-primary">Criar conta</button></form><p><a href="#login">Já tenho conta</a></p>`,
  async conversas() {
    const lista = await api('/conversas');
    return `<h1 class="page">Conversas</h1><form data-form="novaConversa">${campo('titulo', 'text', 'Título da nova conversa')}<button class="btn btn-primary">Criar conversa</button></form><br>
      ${lista.map((c) => `<div class="card"><h2><a href="#conversa/${c.id}">${esc(c.titulo)}</a></h2><div class="btn-row">${btn('renomear', c.id, 'Renomear')}${btn('excluirConversa', c.id, 'Excluir', 'danger')}</div></div>`).join('') || '<p>Crie sua primeira conversa.</p>'}`;
  },
  async conversa(id) {
    const c = await api('/conversas/' + id);
    itens = c.mensagens;
    return `<h1 class="page">${esc(c.titulo)}</h1><video id="video" autoplay playsinline muted hidden></video>
      <div class="btn-row">${btn('camera', id, 'Ligar câmera')}${btn('sinal', id, 'Reconhecer sinal (simulado)', 'primary')}</div><br>
      ${itens.map(msg).join('')}<form data-form="mensagem" data-id="${id}">${campo('texto', 'text', 'Digite a resposta')}
      <div class="btn-row"><button class="btn btn-primary">Enviar</button>${btn('ditar', id, 'Falar')}</div></form>`;
  },
  async favoritos() {
    itens = await api('/favoritos');
    return `<h1 class="page">Favoritos</h1>${itens.map(msg).join('') || '<p>Nenhuma frase favorita.</p>'}`;
  },
  perfil() {
    return `<h1 class="page">Perfil</h1><form data-form="perfil">${campo('nome', 'text', 'Nome', `required value="${esc(localStorage.nome)}"`)}
      ${campo('senha', 'password', 'Nova senha (opcional)', 'minlength="6"')}<button class="btn btn-primary">Salvar alterações</button></form><br>
      <div class="btn-row">${btn('sair', 0, 'Sair')}${btn('excluirConta', 0, 'Excluir conta', 'danger')}</div>`;
  },
};

async function render() {
  stream?.getTracks().forEach((t) => t.stop()); stream = null;
  let [tela, id] = (location.hash.slice(1) || 'conversas').split('/');
  const logado = !!localStorage.token;
  if (!logado && tela !== 'cadastro') tela = 'login';
  if (logado && ['login', 'cadastro'].includes(tela)) tela = 'conversas';
  document.querySelector('#nav').hidden = !logado;
  try { app.innerHTML = await (telas[tela] || telas.conversas)(id); }
  catch (e) { app.innerHTML = `<p role="alert">${esc(e.message)}</p>`; }
}

function entrar({ token, usuario }) {
  localStorage.token = token; localStorage.nome = usuario.nome; location.hash = 'conversas';
}

app.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, tipo = f.dataset.form, d = Object.fromEntries(new FormData(f));
  try {
    if (tipo === 'login' || tipo === 'cadastro') { entrar(await api('/auth/' + tipo, 'POST', d)); }
    else if (tipo === 'novaConversa') await api('/conversas', 'POST', d);
    else if (tipo === 'mensagem') await api(`/conversas/${f.dataset.id}/mensagens`, 'POST', d);
    else { localStorage.nome = (await api('/perfil', 'PUT', d)).nome; alert('Alterações salvas.'); }
    render();
  } catch (err) { alert(err.message); }
});

const acoes = {
  async renomear(id) { const titulo = prompt('Novo título'); if (titulo) await api('/conversas/' + id, 'PUT', { titulo }); },
  async excluirConversa(id) { if (confirm('Excluir esta conversa?')) await api('/conversas/' + id, 'DELETE'); },
  async excluirMsg(id) { if (confirm('Excluir esta mensagem?')) await api('/mensagens/' + id, 'DELETE'); },
  async editarMsg(id) { const texto = prompt('Editar mensagem', itens.find((m) => m.id == id).texto); if (texto) await api('/mensagens/' + id, 'PUT', { texto }); },
  async favoritar(id) { await api('/mensagens/' + id, 'PUT', { favorita: !itens.find((m) => m.id == id).favorita }); },
  falar(id) {
    const u = new SpeechSynthesisUtterance(itens.find((m) => m.id == id).texto); u.lang = 'pt-BR'; speechSynthesis.speak(u); return false;
  },
  async camera() {
    stream = await navigator.mediaDevices.getUserMedia({ video: true });
    const v = document.querySelector('#video'); v.srcObject = stream; v.hidden = false; return false;
  },
  async sinal(id) {
    const v = document.querySelector('#video');
    if (!v.videoWidth) throw new Error('Ligue a câmera e aguarde a imagem.');
    const c = Object.assign(document.createElement('canvas'), { width: 320, height: 240 });
    c.getContext('2d').drawImage(v, 0, 0, 320, 240);
    await api(`/conversas/${id}/mensagens`, 'POST', { tipo: 'LIBRAS', frame: c.toDataURL('image/jpeg') });
  },
  ditar() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) throw new Error('Este navegador não reconhece voz.');
    const r = new SR(); r.lang = 'pt-BR';
    r.onresult = (e) => { app.querySelector('[name=texto]').value = e.results[0][0].transcript; };
    r.start(); return false;
  },
  sair() { localStorage.clear(); location.hash = 'login'; return false; },
  async excluirConta() {
    if (!confirm('Excluir sua conta e todos os dados?')) return false;
    await api('/perfil', 'DELETE'); return acoes.sair();
  },
};
app.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-acao]');
  if (!b) return;
  try { if ((await acoes[b.dataset.acao](b.dataset.id)) !== false) render(); }
  catch (err) { alert(err.message); }
});
addEventListener('hashchange', render);
render();
navigator.serviceWorker?.register('sw.js');
