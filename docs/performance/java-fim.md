# Java completion benchmarks

For short pauses while typing, start with **1.5B 8-bit**. If you can wait around 300 ms and spare about 6 GB for the server, try **7B 4-bit**. If you can wait half a second, **7B 8-bit** matched the most edits by that deadline.

Choose a standalone model or a LoRA from the [1.5B](https://huggingface.co/collections/OpenInline/openinline-java-fim-15b-6b22089f54f0c61b2a9d6ec0) or [7B](https://huggingface.co/collections/OpenInline/openinline-java-fim-7b-6b2208a058650957d6c0ee15) collection. Follow the [oMLX](../providers/omlx.md#java-fim) or [llama.cpp](../providers/llama-cpp.md#java-fim) instructions, then [select the model for Java](../configuration/languages.md#use-a-java-model). The timings below apply to MLX on Apple silicon.

!!! note "OpenInline 0.11.0 · Preview results available"
    These measurements used the 0.11.0 preview and Java FIM v0.1.0. A separate comparison using the published extension is pending. The [executable tests](#does-the-code-work) give alternative solutions credit.

## How long can you wait?

We ran the same 512 Java gaps once per configuration in the OpenInline 0.11.0 preview. A match reproduces the original insertion exactly. The deadline columns count only matches ready in time. A different implementation may also work, as the [executable tests](#does-the-code-work) show.

| MLX model | Matches / 512 | ≤150 ms | ≤250 ms | ≤500 ms | Median | P95 | Peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1.5B Base Q8 | 159 | 145 | 152 | 159 | 82.6 ms | 454.9 ms | 3.30 GB |
| 1.5B Q8 + Java LoRA | 172 | 167 | 172 | 172 | 80.3 ms | 154.1 ms | 3.30 GB |
| 1.5B Java Q8 | 173 | 169 | 173 | 173 | 78.1 ms | 146.4 ms | 3.29 GB |
| 1.5B Base Q4 | 146 | 132 | 137 | 146 | 79.2 ms | 385.6 ms | 2.54 GB |
| 1.5B Java Q4 | 161 | 159 | 161 | 161 | 70.8 ms | 145.8 ms | 2.58 GB |
| 7B Base Q8 | 190 | 32 | 127 | 187 | 238.5 ms | 715.5 ms | 9.65 GB |
| 7B Q8 + Java LoRA | 216 | 32 | 148 | 214 | 232.5 ms | 432.1 ms | 9.68 GB |
| 7B Java Q8 | 216 | 35 | 151 | 215 | 229.3 ms | 424.3 ms | 9.66 GB |
| 7B Base Q4 | 185 | 67 | 159 | 184 | 190.5 ms | 464.9 ms | 5.87 GB |
| 7B Java Q4 | 198 | 74 | 174 | 198 | 184.4 ms | 307.8 ms | 5.87 GB |

Q8 and Q4 mean 8-bit and 4-bit weights. **Base** is unadapted Qwen2.5-Coder. **Java** includes the adapter in the model weights. **Q8 + Java LoRA** loads the adapter separately on the same Q8 base.

At 250 ms, 1.5B Java Q8 and 7B Java Q4 were effectively tied. The larger model pulled ahead by 300 ms, with 190 matches against 173. Both adapters reduced long waits. For identical suggestions, median time changed by only a few milliseconds. Much of the difference came from where generation stopped.

## How often did the model reproduce the original edit?

We replayed saved responses for 1,873 gaps from 1,696 Java files. The 512 live gaps above are a subset. We checked each insertion in the full file with a Java parser. The original files parsed cleanly. We counted silence as a miss and checked only nonempty insertions for new parse errors.

| Q8 model | Base matches | LoRA matches | Gained | Lost | Base errors | LoRA errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1.5B | 638 | 701 | 89 | 26 | 58 | 21 |
| 7B | 767 | 837 | 110 | 40 | 42 | 16 |

The 1.5B adapter recovered 63 more edits and the 7B adapter recovered 70 more. Both helped on shorter edits, including partial names and expressions. On 229 whole blocks, 1.5B gained one match and 7B broke even. These are previously evaluated examples. All 2,048 live Q8 base and separate adapter results agreed with the saved responses after processing.

**Check comparisons and inferred values.** On a separate set of 144 prompts that required using supplied facts, matches fell from 39 to 23 for 1.5B and from 84 to 76 for 7B. [Java filters](../troubleshooting/index.md#java-completion-filters) can catch some repetitive suggestions, but they cannot verify the intended logic.

## Does the code work?

We created 160 standalone Java tasks with 479 input checks. Each suggestion had to compile and return the expected result for every input. This gives alternatives credit when they differ from the reference. The 1.5B and 7B adapters passed one and two more tasks than their Q8 bases. These small differences leave a general correctness improvement uncertain.

| MLX model | Reference matches | Other passing solutions | Passed / 160 |
| --- | ---: | ---: | ---: |
| 1.5B Base Q8 | 100 | 30 | 130 |
| 1.5B Q8 + Java LoRA | 101 | 30 | 131 |
| 1.5B Java Q8 | 100 | 31 | 131 |
| 1.5B Base Q4 | 78 | 39 | 117 |
| 1.5B Java Q4 | 82 | 39 | 121 |
| 7B Base Q8 | 111 | 33 | 144 |
| 7B Q8 + Java LoRA | 112 | 34 | 146 |
| 7B Java Q8 | 113 | 33 | 146 |
| 7B Base Q4 | 114 | 32 | 146 |
| 7B Java Q4 | 113 | 34 | 147 |

The tasks cover ten categories, including collections, streams, dates, loops and error handling. They favor small methods. We froze the prompts, references and inputs before generation, reviewed the outputs and tested them with JDK 18.0.1 targeting Java 17. For the queue task, we also checked that reading the first item left the queue unchanged. Passing these inputs does not prove equivalence for all callers. We never ran the source projects or the models’ edits to them.

## Test conditions

- OpenInline 0.11.0 preview ([`3ea75d7`](https://github.com/OpenInline/OpenInline/commit/3ea75d7a2db86f041f1292c7b3d619e4dd49660c)), OpenInline Java FIM v0.1.0 (J4-B), oMLX 0.8.5, M5 Ultra Mac Studio with 256 GB of unified memory.
- Greedy Qwen FIM, automatic stopping, responsive context, 128 output tokens and a three-second timeout. Cross-file definitions, guidance, completion reuse and server prompt caching were off.
- The live sample covered 121 source-owner groups. We selected gaps by prompt hash in proportion to the original edit categories. We warmed each model and ran it alone. Prompt order was identical across models. Some CPU grading overlapped the two Q4 base runs.
- Times cover request dispatch through the extension’s streaming and stopping logic. They exclude loading, typing delay and VS Code rendering. P95 is the time by which 95% of requests finished. Peak server process memory was sampled every 100 ms. Allow extra memory for macOS, VS Code and language tools.

[Aggregate results](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/languages/java-fim.json) · [Separate language regression tests](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/languages)
