/* Checklist de vistorias. Rota física dentro do quarto, gravidade por item.
   P1 bloqueia liberação, P2 corrige em 24h, P3 é estético. */

window.VISTORIA_DATA = {
  zones: [
    {
      id: "porta",
      name: "Porta e entrada",
      items: [
        { id: "fechadura", label: "Fechadura ou chave não funciona", grade: "P1" },
        { id: "macaneta", label: "Maçaneta quebrada", grade: "P1" },
        { id: "dobradica", label: "Porta arrastando ou dobradiça solta", grade: "P2" },
        { id: "trava", label: "Trava, olho mágico ou corrente quebrada", grade: "P1" },
        { id: "numero", label: "Número do quarto ou plaqueta faltando", grade: "P3" }
      ]
    },
    {
      id: "banheiro",
      name: "Banheiro",
      items: [
        { id: "infiltracao_banheiro", label: "Infiltração no banheiro", grade: "P1" },
        { id: "descarga", label: "Descarga quebrada", grade: "P1" },
        { id: "chuveiro", label: "Chuveiro pingando", grade: "P2" },
        { id: "puxador_box", label: "Puxador do box faltando", grade: "P2" },
        { id: "box_vazando", label: "Box vazando ou silicone solto", grade: "P2" },
        { id: "espelho_quebrado", label: "Espelho quebrado", grade: "P1" },
        { id: "espelho_manchado", label: "Espelho manchado ou descolado", grade: "P3" },
        { id: "luz_banheiro", label: "Luz do banheiro queimada", grade: "P2" },
        { id: "tomada_banheiro", label: "Tomada do banheiro não funciona", grade: "P2" },
        { id: "torneira", label: "Torneira ou sifão pingando", grade: "P2" },
        { id: "ralo", label: "Ralo entupido ou água parada", grade: "P1" },
        { id: "vaso", label: "Vaso com tampa ou assento quebrado", grade: "P2" },
        { id: "porta_banheiro", label: "Porta do banheiro ou fecho quebrado", grade: "P2" },
        { id: "papel", label: "Suporte de papel higiênico quebrado", grade: "P3" }
      ]
    },
    {
      id: "quarto",
      name: "Quarto",
      items: [
        { id: "varao", label: "Varão de cortina quebrado", grade: "P2" },
        { id: "cama", label: "Cama quebrada", grade: "P1" },
        { id: "colchao", label: "Colchão rasgado ou manchado", grade: "P3" },
        { id: "roupa_cama", label: "Roupa de cama rasgada ou manchada", grade: "P2" },
        { id: "armario", label: "Armário quebrado", grade: "P2" },
        { id: "tv_defeito", label: "TV com defeito", grade: "P2" },
        { id: "tv_quebrada", label: "TV quebrada", grade: "P1" },
        { id: "controle", label: "Controle remoto faltando ou sem função", grade: "P3" },
        { id: "frigobar", label: "Frigobar com defeito", grade: "P2" },
        { id: "ar", label: "Ar-condicionado com defeito", grade: "P1" },
        { id: "luz_quarto", label: "Luz do quarto queimada", grade: "P2" },
        { id: "tomada", label: "Tomada não funciona", grade: "P1" },
        { id: "sensor", label: "Sensor de presença não funciona", grade: "P2" },
        { id: "cortina", label: "Cortina ou blackout com defeito", grade: "P3" },
        { id: "cofre", label: "Cofre com defeito", grade: "P2" },
        { id: "telefone", label: "Telefone sem linha", grade: "P3" },
        { id: "wifi", label: "Wi-Fi fraco no quarto", grade: "P2" },
        { id: "secador", label: "Secador com defeito", grade: "P3" },
        { id: "fumaca", label: "Detector de fumaça ausente ou lacrado", grade: "P1" }
      ]
    },
    {
      id: "estrutura",
      name: "Piso, paredes e teto",
      items: [
        { id: "infiltracao_teto", label: "Infiltração no teto", grade: "P1" },
        { id: "infiltracao_parede", label: "Infiltração na parede", grade: "P1" },
        { id: "parede_suja", label: "Parede suja", grade: "P3" },
        { id: "parede_rabiscada", label: "Parede rabiscada", grade: "P3" },
        { id: "piso", label: "Piso quebrado", grade: "P2" },
        { id: "rodape", label: "Rodapé solto", grade: "P3" },
        { id: "mofo", label: "Mofo ou cheiro de mofo", grade: "P1" },
        { id: "teto", label: "Teto manchado ou com pintura ruim", grade: "P3" }
      ]
    },
    {
      id: "consumo",
      name: "Consumo e achados",
      items: [
        { id: "achados", label: "Pertences esquecidos pelo hóspede", grade: "P1" },
        { id: "amenities", label: "Amenities faltando", grade: "P3" },
        { id: "toalhas", label: "Toalhas faltando", grade: "P3" },
        { id: "lixo", label: "Lixo ou resíduo deixado", grade: "P3" }
      ]
    }
  ],
  optionalAreas: [
    {
      id: "cozinha",
      name: "Cozinha",
      items: [
        { id: "fogao", label: "Fogão ou forno com defeito", grade: "P1" },
        { id: "exaustao", label: "Exaustão sem funcionar", grade: "P1" },
        { id: "camara", label: "Câmara fria ou geladeira com defeito", grade: "P1" },
        { id: "pia_cozinha", label: "Pia ou torneira vazando", grade: "P2" },
        { id: "pragas_cozinha", label: "Sinal de praga", grade: "P1" },
        { id: "piso_cozinha", label: "Piso ou parede danificada", grade: "P2" },
        { id: "extintor_cozinha", label: "Extintor vencido ou ausente", grade: "P1" }
      ]
    },
    {
      id: "salao",
      name: "Salão",
      items: [
        { id: "mesas", label: "Mesa ou cadeira danificada", grade: "P2" },
        { id: "piso_salao", label: "Piso danificado", grade: "P2" },
        { id: "luz_salao", label: "Iluminação com defeito", grade: "P2" },
        { id: "ar_salao", label: "Ar-condicionado com defeito", grade: "P1" },
        { id: "tomada_salao", label: "Tomada não funciona", grade: "P2" },
        { id: "decoracao", label: "Decoração danificada", grade: "P3" }
      ]
    },
    {
      id: "corredores",
      name: "Corredores de todos os andares",
      items: [
        { id: "luz_corredor", label: "Iluminação com defeito", grade: "P2" },
        { id: "piso_corredor", label: "Piso danificado", grade: "P2" },
        { id: "parede_corredor", label: "Parede suja ou danificada", grade: "P3" },
        { id: "sinalizacao", label: "Sinalização de emergência apagada", grade: "P1" },
        { id: "extintor", label: "Extintor vencido ou ausente", grade: "P1" }
      ]
    },
    {
      id: "corta_fogo",
      name: "Corredor da porta corta-fogo",
      items: [
        { id: "porta_fogo", label: "Porta corta-fogo não fecha ou não trava", grade: "P1" },
        { id: "batente_fogo", label: "Batente ou vedação danificada", grade: "P1" },
        { id: "luz_fogo", label: "Iluminação com defeito", grade: "P2" },
        { id: "obstrucao", label: "Obstrução no corredor de fuga", grade: "P1" }
      ]
    },
    {
      id: "escadas",
      name: "Escadas",
      items: [
        { id: "corrimao", label: "Corrimão solto", grade: "P1" },
        { id: "degrau", label: "Degrau quebrado ou solto", grade: "P1" },
        { id: "luz_escada", label: "Iluminação com defeito", grade: "P2" },
        { id: "sinal_escada", label: "Sinalização apagada", grade: "P1" },
        { id: "porta_escada", label: "Porta corta-fogo com defeito", grade: "P1" }
      ]
    },
    {
      id: "recepcao",
      name: "Recepção",
      items: [
        { id: "balcao", label: "Balcão danificado", grade: "P3" },
        { id: "luz_recepcao", label: "Iluminação com defeito", grade: "P2" },
        { id: "tomada_recepcao", label: "Tomada não funciona", grade: "P2" },
        { id: "piso_recepcao", label: "Piso danificado", grade: "P2" },
        { id: "cadeira_recepcao", label: "Cadeira danificada", grade: "P3" }
      ]
    },
    {
      id: "banheiros_publicos",
      name: "Banheiros públicos",
      items: [
        { id: "descarga_pub", label: "Descarga quebrada", grade: "P1" },
        { id: "torneira_pub", label: "Torneira vazando", grade: "P2" },
        { id: "sabonete", label: "Sabonete ou papel faltando", grade: "P3" },
        { id: "luz_pub", label: "Iluminação com defeito", grade: "P2" },
        { id: "espelho_pub", label: "Espelho quebrado", grade: "P1" }
      ]
    },
    {
      id: "fachada",
      name: "Fachada",
      items: [
        { id: "letreiro", label: "Letreiro apagado ou danificado", grade: "P2" },
        { id: "pintura_fachada", label: "Pintura danificada", grade: "P3" },
        { id: "vidros", label: "Vidro quebrado", grade: "P1" },
        { id: "luz_fachada", label: "Iluminação externa com defeito", grade: "P2" },
        { id: "calcada", label: "Calçada ou acesso danificado", grade: "P2" }
      ]
    }
  ],
  types: [
    { id: "V0", name: "V0 · entrada", hint: "Antes do hóspede entrar. Prova o estado inicial." },
    { id: "V1", name: "V1 · pós check-out", hint: "Depois da saída. Encontra o que foi danificado." },
    { id: "V2", name: "V2 · liberação", hint: "Depois da manutenção. Confirma que pode vender." }
  ]
};
