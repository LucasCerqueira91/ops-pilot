

referencia do que o agente deve monitAr 

export async function runChat(input: ChatInput){
    const conversation = input.conversationid ?? convertMessagesToCompletionsMessageParams.create();
    //buscando as 12 ultimas mensagens do historico de conversa
    const history = conversation.lastMessages(converasationId, 12);

    conversation.append(conversationId, "user", input.message);
    const result = await strategy.run({message: input.message, history: history});
    conversations.append(conversationId, "assistant", result.answer);

    return {conversationId,...result, metrics: {...result.metrics, history.Messages: history.length}};
    
}
