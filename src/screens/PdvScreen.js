import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  FlatList,
  StyleSheet,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useStore } from '../context/StoreContext';
import { formatCurrency, getTodayBR, parseDateBRToISO } from '../utils/formatters';

const FORMAS_PAGAMENTO = ['Pix', 'Dinheiro', 'Cartão de Crédito', 'Parcelado/Crediário'];

function parseValorBR(val) {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  const limpo = String(val).replace(/\./g, '').replace(',', '.');
  return Math.max(0, parseFloat(limpo) || 0);
}

export default function PdvScreen() {
  const { produtos, clientes, addCliente, registrarVenda } = useStore();

  const [clienteSelecionado, setClienteSelecionado] = useState(null);
  const [carrinho, setCarrinho] = useState([]);
  const [formaPagamento, setFormaPagamento] = useState('Pix');
  const [numParcelas, setNumParcelas] = useState('2');
  const [entradaInput, setEntradaInput] = useState('');
  const [dataPrimeiraParcela, setDataPrimeiraParcela] = useState(getTodayBR());

  const [modalCliente, setModalCliente] = useState(false);
  const [modalProduto, setModalProduto] = useState(false);
  const [buscaProd, setBuscaProd] = useState('');

  const [novoCliNome, setNovoCliNome] = useState('');
  const [novoCliTel, setNovoCliTel] = useState('');
  const [novoCliObs, setNovoCliObs] = useState('');

  const totalVenda = carrinho.reduce(
    (acc, item) => acc + (Number(item.valorUnitario) || 0) * item.quantidade,
    0
  );

  const entradaNum = Math.min(totalVenda, parseValorBR(entradaInput));
  const saldoParcelar = Math.max(0, totalVenda - entradaNum);
  const qtdParcNum = parseInt(numParcelas, 10) || 1;

  const handleCadastrarClienteRapido = async () => {
    if (!novoCliNome.trim() || !novoCliTel.trim()) {
      Alert.alert('Atenção', 'Preencha nome e telefone.');
      return;
    }
    const criado = await addCliente({
      nome: novoCliNome,
      telefone: novoCliTel,
      observacao: novoCliObs,
    });
    setClienteSelecionado(criado);
    setNovoCliNome('');
    setNovoCliTel('');
    setNovoCliObs('');
    setModalCliente(false);
  };

  const adicionarAoCarrinho = (produto) => {
    if (produto.quantidade <= 0) {
      Alert.alert('Sem estoque', 'Este item está com estoque zerado.');
      return;
    }

    const existente = carrinho.find((i) => i.produtoId === produto.id);
    if (existente) {
      if (existente.quantidade + 1 > produto.quantidade) {
        Alert.alert('Limite de estoque', `Apenas ${produto.quantidade} unidade(s) disponível(is).`);
        return;
      }
      setCarrinho(
        carrinho.map((i) =>
          i.produtoId === produto.id ? { ...i, quantidade: i.quantidade + 1 } : i
        )
      );
    } else {
      setCarrinho([
        ...carrinho,
        {
          produtoId: produto.id,
          codigo: produto.codigo,
          nome: produto.nome,
          medidasCor: produto.medidasCor,
          quantidade: 1,
          valorOriginal: produto.valorVenda,
          valorUnitario: produto.valorVenda,
          valorInput: String(produto.valorVenda.toFixed(2)).replace('.', ','),
          estoqueDisponivel: produto.quantidade,
        },
      ]);
    }
    setModalProduto(false);
  };

  const alterarValorUnitario = (produtoId, textoValor) => {
    const limpo = textoValor.replace(/[^0-9.,]/g, '');
    const numerico = parseFloat(limpo.replace(',', '.'));
    setCarrinho((prev) =>
      prev.map((item) => {
        if (item.produtoId === produtoId) {
          return {
            ...item,
            valorInput: limpo,
            valorUnitario: isNaN(numerico) ? 0 : numerico,
          };
        }
        return item;
      })
    );
  };

  const alterarQtdCarrinho = (produtoId, delta) => {
    setCarrinho((prev) =>
      prev
        .map((item) => {
          if (item.produtoId === produtoId) {
            const novaQtd = item.quantidade + delta;
            if (novaQtd > item.estoqueDisponivel) {
              Alert.alert('Estoque máximo atingido');
              return item;
            }
            return { ...item, quantidade: novaQtd };
          }
          return item;
        })
        .filter((item) => item.quantidade > 0)
    );
  };

  const finalizarVenda = async () => {
    if (!clienteSelecionado) {
      Alert.alert('Cliente obrigatório', 'Selecione ou cadastre um cliente para a venda.');
      return;
    }
    if (carrinho.length === 0) {
      Alert.alert('Carrinho vazio', 'Adicione pelo menos um item à venda.');
      return;
    }

    const itemInvalido = carrinho.find((i) => (Number(i.valorUnitario) || 0) <= 0);
    if (itemInvalido) {
      Alert.alert('Valor inválido', `Informe um valor maior que zero para ${itemInvalido.nome}.`);
      return;
    }

    const qtdParc = parseInt(numParcelas, 10) || 1;
    if (formaPagamento === 'Parcelado/Crediário') {
      if (qtdParc < 1) {
        Alert.alert('Parcelamento inválido', 'Informe ao menos 1 parcela.');
        return;
      }
      if (parseValorBR(entradaInput) > totalVenda) {
        Alert.alert('Entrada inválida', 'A entrada não pode ser maior que o valor total da venda.');
        return;
      }
    }

    const dataISO = parseDateBRToISO(dataPrimeiraParcela);
    if (formaPagamento === 'Parcelado/Crediário' && (!dataISO || dataISO.length < 10)) {
      Alert.alert('Data inválida', 'Informe o 1º vencimento no formato DD/MM/AAAA.');
      return;
    }

    await registrarVenda({
      cliente: clienteSelecionado,
      itensCarrinho: carrinho,
      formaPagamento,
      numParcelas: qtdParc,
      entrada: formaPagamento === 'Parcelado/Crediário' ? entradaNum : 0,
      dataPrimeiraParcelaISO: dataISO,
    });

    Alert.alert('Venda Concluída!', 'Estoque atualizado e pedido registrado com sucesso.');
    setClienteSelecionado(null);
    setCarrinho([]);
    setFormaPagamento('Pix');
    setNumParcelas('2');
    setEntradaInput('');
    setDataPrimeiraParcela(getTodayBR());
  };

  const produtosDisponiveis = produtos.filter(
    (p) =>
      p.quantidade > 0 &&
      (p.nome.toLowerCase().includes(buscaProd.toLowerCase()) ||
        p.codigo.toLowerCase().includes(buscaProd.toLowerCase()))
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={styles.sectionTitle}>1. Cliente</Text>
      <TouchableOpacity style={styles.selectorBox} onPress={() => setModalCliente(true)}>
        <Ionicons name="person" size={20} color="#1E5631" />
        <Text style={styles.selectorText}>
          {clienteSelecionado
            ? `${clienteSelecionado.nome} (${clienteSelecionado.telefone})`
            : 'Selecionar ou cadastrar cliente...'}
        </Text>
        <Ionicons name="chevron-down" size={20} color="#666" />
      </TouchableOpacity>

      <View style={styles.rowBetween}>
        <Text style={styles.sectionTitle}>2. Itens da Venda</Text>
        <TouchableOpacity style={styles.btnAddProd} onPress={() => setModalProduto(true)}>
          <Ionicons name="add" size={18} color="#FFF" />
          <Text style={styles.btnAddProdText}>Adicionar Item</Text>
        </TouchableOpacity>
      </View>

      {carrinho.length === 0 ? (
        <View style={styles.emptyCart}>
          <Text style={{ color: '#6B7280' }}>Nenhum item adicionado ainda.</Text>
        </View>
      ) : (
        carrinho.map((item) => {
          const temDesconto = item.valorUnitario < item.valorOriginal;
          const descontoValor = item.valorOriginal - item.valorUnitario;

          return (
            <View key={item.produtoId} style={styles.cartItem}>
              <View style={styles.cartTopRow}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.cartTitle}>
                    {item.codigo} - {item.nome}
                  </Text>
                  <Text style={styles.cartSubOriginal}>
                    Tabela: {formatCurrency(item.valorOriginal)}
                  </Text>
                </View>

                <View style={styles.qtdControls}>
                  <TouchableOpacity onPress={() => alterarQtdCarrinho(item.produtoId, -1)}>
                    <Ionicons name="remove-circle" size={26} color="#D90429" />
                  </TouchableOpacity>
                  <Text style={styles.qtdNum}>{item.quantidade}</Text>
                  <TouchableOpacity onPress={() => alterarQtdCarrinho(item.produtoId, 1)}>
                    <Ionicons name="add-circle" size={26} color="#1E5631" />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.priceEditRow}>
                <View style={styles.priceInputGroup}>
                  <Text style={styles.priceEditLabel}>Valor un. (R$):</Text>
                  <TextInput
                    style={styles.priceInput}
                    keyboardType="decimal-pad"
                    value={item.valorInput}
                    onChangeText={(txt) => alterarValorUnitario(item.produtoId, txt)}
                    selectTextOnFocus
                  />
                </View>

                <View style={{ alignItems: 'flex-end' }}>
                  {temDesconto && (
                    <Text style={styles.descontoBadge}>
                      Desc: -{formatCurrency(descontoValor * item.quantidade)}
                    </Text>
                  )}
                  <Text style={styles.subtotalItemText}>
                    Subtotal: {formatCurrency(item.valorUnitario * item.quantidade)}
                  </Text>
                </View>
              </View>
            </View>
          );
        })
      )}

      <Text style={styles.sectionTitle}>3. Forma de Pagamento</Text>
      <View style={styles.pagamentosGrid}>
        {FORMAS_PAGAMENTO.map((forma) => {
          const ativo = formaPagamento === forma;
          return (
            <TouchableOpacity
              key={forma}
              style={[styles.pagamentoBtn, ativo && styles.pagamentoBtnAtivo]}
              onPress={() => setFormaPagamento(forma)}
            >
              <Text style={[styles.pagamentoText, ativo && styles.pagamentoTextAtivo]}>
                {forma}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {formaPagamento === 'Parcelado/Crediário' && (
        <View style={styles.crediarioBox}>
          <Text style={styles.crediarioTitle}>Configuração do Parcelamento</Text>

          <View style={styles.rowInputs}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.inputLabel}>Entrada opcional (R$)</Text>
              <TextInput
                style={styles.input}
                placeholder="0,00"
                keyboardType="decimal-pad"
                value={entradaInput}
                onChangeText={setEntradaInput}
              />
            </View>
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text style={styles.inputLabel}>Nº de Parcelas</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={numParcelas}
                onChangeText={setNumParcelas}
              />
            </View>
          </View>

          <Text style={styles.inputLabel}>
            1º Vencimento (DD/MM/AAAA) — demais a cada 30 dias
          </Text>
          <TextInput
            style={styles.input}
            placeholder="DD/MM/AAAA"
            value={dataPrimeiraParcela}
            onChangeText={setDataPrimeiraParcela}
          />

          {totalVenda > 0 && (
            <View style={styles.dividaResumoBox}>
              <View style={styles.rowBetween}>
                <Text style={styles.dividaLabel}>Dívida (Valor Final):</Text>
                <Text style={styles.dividaValor}>{formatCurrency(totalVenda)}</Text>
              </View>
              {entradaNum > 0 && (
                <View style={styles.rowBetween}>
                  <Text style={styles.dividaLabel}>Entrada (paga hoje):</Text>
                  <Text style={[styles.dividaValor, { color: '#059669' }]}>
                    - {formatCurrency(entradaNum)}
                  </Text>
                </View>
              )}
              <View style={styles.rowBetween}>
                <Text style={styles.dividaLabel}>Saldo a parcelar:</Text>
                <Text style={[styles.dividaValor, { color: '#92400E' }]}>
                  {formatCurrency(saldoParcelar)}
                </Text>
              </View>
              <Text style={styles.parcelaResumo}>
                {saldoParcelar > 0
                  ? `Serão geradas ${qtdParcNum}x de ${formatCurrency(
                      saldoParcelar / qtdParcNum
                    )} (a cada 30 dias)`
                  : 'Entrada cobre 100% da venda (pedido será salvo como Quitado).'}
              </Text>
            </View>
          )}
        </View>
      )}

      <View style={styles.totalContainer}>
        <Text style={styles.totalLabel}>
          {formaPagamento === 'Parcelado/Crediário' ? 'DÍVIDA / TOTAL DA VENDA' : 'TOTAL DA VENDA'}
        </Text>
        <Text style={styles.totalValor}>{formatCurrency(totalVenda)}</Text>
      </View>

      <TouchableOpacity style={styles.btnFinalizar} onPress={finalizarVenda}>
        <Ionicons name="checkmark-circle" size={24} color="#FFF" />
        <Text style={styles.btnFinalizarText}>Finalizar Venda</Text>
      </TouchableOpacity>

      <Modal visible={modalCliente} animationType="slide">
        <View style={styles.modalFull}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Selecionar Cliente</Text>
            <TouchableOpacity onPress={() => setModalCliente(false)}>
              <Ionicons name="close" size={28} color="#333" />
            </TouchableOpacity>
          </View>

          <View style={styles.quickClientBox}>
            <Text style={styles.quickClientTitle}>+ Cadastro Rápido</Text>
            <TextInput
              style={styles.input}
              placeholder="Nome do cliente *"
              value={novoCliNome}
              onChangeText={setNovoCliNome}
            />
            <TextInput
              style={styles.input}
              placeholder="Telefone / WhatsApp *"
              keyboardType="phone-pad"
              value={novoCliTel}
              onChangeText={setNovoCliTel}
            />
            <TextInput
              style={styles.input}
              placeholder="Observação (ex: indicação, preferência...)"
              value={novoCliObs}
              onChangeText={setNovoCliObs}
            />
            <TouchableOpacity
              style={styles.btnQuickClient}
              onPress={handleCadastrarClienteRapido}
            >
              <Text style={{ color: '#FFF', fontWeight: 'bold' }}>
                Cadastrar e Selecionar
              </Text>
            </TouchableOpacity>
          </View>

          <FlatList
            data={clientes}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.selectRow}
                onPress={() => {
                  setClienteSelecionado(item);
                  setModalCliente(false);
                }}
              >
                <Text style={{ fontWeight: 'bold', fontSize: 15 }}>{item.nome}</Text>
                <Text style={{ color: '#666' }}>{item.telefone}</Text>
                {item.observacao ? (
                  <Text style={{ color: '#4B5563', fontSize: 12, fontStyle: 'italic' }}>
                    Obs: {item.observacao}
                  </Text>
                ) : null}
              </TouchableOpacity>
            )}
          />
        </View>
      </Modal>

      <Modal visible={modalProduto} animationType="slide">
        <View style={styles.modalFull}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Escolher Item do Estoque</Text>
            <TouchableOpacity onPress={() => setModalProduto(false)}>
              <Ionicons name="close" size={28} color="#333" />
            </TouchableOpacity>
          </View>

          <TextInput
            style={styles.input}
            placeholder="Filtrar por código (TM001) ou nome..."
            value={buscaProd}
            onChangeText={setBuscaProd}
          />

          <FlatList
            data={produtosDisponiveis}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.selectRow}
                onPress={() => adicionarAoCarrinho(item)}
              >
                <View style={styles.rowBetween}>
                  <Text style={{ fontWeight: 'bold', color: '#1E5631' }}>
                    {item.codigo} - {item.nome}
                  </Text>
                  <Text style={{ fontWeight: 'bold' }}>
                    {formatCurrency(item.valorVenda)}
                  </Text>
                </View>
                <Text style={{ color: '#666', fontSize: 13 }}>
                  {item.medidasCor} | Disponível: {item.quantidade} un.
                </Text>
              </TouchableOpacity>
            )}
            ListEmptyComponent={
              <Text style={{ textAlign: 'center', marginTop: 20, color: '#666' }}>
                Nenhum item disponível em estoque.
              </Text>
            }
          />
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F6F5', padding: 14 },
  sectionTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#1F2937',
    marginTop: 12,
    marginBottom: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  selectorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    gap: 10,
  },
  selectorText: { flex: 1, fontSize: 15, color: '#111827' },
  btnAddProd: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E5631',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
  },
  btnAddProdText: { color: '#FFF', fontWeight: 'bold', fontSize: 13 },
  emptyCart: {
    backgroundColor: '#FFF',
    padding: 20,
    borderRadius: 10,
    alignItems: 'center',
  },
  cartItem: {
    backgroundColor: '#FFF',
    padding: 12,
    borderRadius: 10,
    marginBottom: 10,
    elevation: 1,
  },
  cartTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cartTitle: { fontWeight: 'bold', fontSize: 14, color: '#1F2937' },
  cartSubOriginal: { color: '#6B7280', fontSize: 12, marginTop: 2 },
  qtdControls: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  qtdNum: { fontSize: 16, fontWeight: 'bold' },
  priceEditRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  priceInputGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  priceEditLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },
  priceInput: {
    borderWidth: 1,
    borderColor: '#1E5631',
    backgroundColor: '#F9FAFB',
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 38,
    width: 96,
    fontSize: 15,
    fontWeight: 'bold',
    color: '#1E5631',
    textAlign: 'right',
  },
  descontoBadge: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#D97706',
    marginBottom: 2,
  },
  subtotalItemText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#1E5631',
  },
  pagamentosGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pagamentoBtn: {
    width: '48%',
    backgroundColor: '#FFF',
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    alignItems: 'center',
  },
  pagamentoBtnAtivo: { backgroundColor: '#1E5631', borderColor: '#1E5631' },
  pagamentoText: { fontWeight: '600', color: '#374151' },
  pagamentoTextAtivo: { color: '#FFF' },
  crediarioBox: {
    backgroundColor: '#FFF',
    padding: 14,
    borderRadius: 10,
    marginTop: 10,
    borderLeftWidth: 4,
    borderLeftColor: '#D97706',
  },
  crediarioTitle: { fontWeight: 'bold', color: '#92400E', marginBottom: 8 },
  rowInputs: { flexDirection: 'row' },
  inputLabel: { fontSize: 12, color: '#4B5563', marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 42,
    backgroundColor: '#FFF',
    marginBottom: 8,
  },
  dividaResumoBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 8,
    padding: 10,
    marginTop: 4,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 2,
  },
  dividaLabel: { fontSize: 13, color: '#4B5563' },
  dividaValor: { fontSize: 13, fontWeight: 'bold', color: '#1F2937' },
  parcelaResumo: { fontWeight: 'bold', color: '#1E5631', marginTop: 6, fontSize: 13 },
  totalContainer: {
    backgroundColor: '#E8F3EE',
    padding: 16,
    borderRadius: 12,
    marginTop: 18,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalLabel: { fontSize: 14, fontWeight: 'bold', color: '#1E5631' },
  totalValor: { fontSize: 22, fontWeight: 'bold', color: '#1E5631' },
  btnFinalizar: {
    backgroundColor: '#1E5631',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 16,
    borderRadius: 12,
    marginTop: 14,
    gap: 8,
  },
  btnFinalizarText: { color: '#FFF', fontSize: 17, fontWeight: 'bold' },
  modalFull: { flex: 1, backgroundColor: '#F4F6F5', padding: 16, paddingTop: 40 },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#1E5631' },
  quickClientBox: {
    backgroundColor: '#E8F3EE',
    padding: 12,
    borderRadius: 10,
    marginBottom: 14,
  },
  quickClientTitle: { fontWeight: 'bold', color: '#1E5631', marginBottom: 8 },
  btnQuickClient: {
    backgroundColor: '#1E5631',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  selectRow: {
    backgroundColor: '#FFF',
    padding: 14,
    borderRadius: 10,
    marginBottom: 8,
  },
});
