"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {validarCadastro}=require("./criar-conta-auth-piloto.cjs");
const {criarLimitadorLogin}=require("../importacoes/limitar-login-piloto.cjs");
const cadastro=senha=>({nome:"Pessoa fictícia",email:"teste@example.invalid",senha});
for(const [titulo,senha] of [
 ["quatro caracteres","Ab1!"],
 ["oito caracteres","Ab1!2345"],
 ["onze caracteres","Ab1!2345678"],
 ["sem símbolo","Ab1234567890"],
 ["sem número","Abcdefghijk!"],
 ["sem maiúscula","abc12345678!"],
 ["sem minúscula","ABC12345678!"],
 ["acima de 72 bytes","Ab1!"+"á".repeat(35)]
])test("política operacional rejeita "+titulo,()=>assert.throws(()=>validarCadastro(cadastro(senha)),{code:"CADASTRO_INVALIDO"}));
test("política operacional aceita credencial fictícia de 12 caracteres",()=>{
 const d=cadastro("Ab1!23456789");
 assert.equal(validarCadastro(d).senha,d.senha);
});
test("limitador corrente bloqueia a sexta tentativa por conta na mesma instância",()=>{
 let agora=0;const limiter=criarLimitadorLogin({agora:()=>agora});
 for(let i=0;i<5;i++)assert.equal(limiter.verificar("teste@example.invalid").permitido,true);
 assert.equal(limiter.verificar("TESTE@example.invalid").permitido,false);
 agora=300001;
 assert.equal(limiter.verificar("teste@example.invalid").permitido,true);
});
