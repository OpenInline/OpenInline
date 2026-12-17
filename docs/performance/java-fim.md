# Java completion benchmarks

<a id="openinline-java-fim"></a>

For quick edits, try **Java FIM 1.5B 8-bit**. With about 6 GB for oMLX, **7B 4-bit** matched 25 more edits and passed 16 more executable tasks. **7B 8-bit** matched the most edits overall, but fewer arrived within 250 ms.

Choose a standalone model or a LoRA from the [1.5B](https://huggingface.co/collections/OpenInline/openinline-java-fim-15b-6b22089f54f0c61b2a9d6ec0) or [7B](https://huggingface.co/collections/OpenInline/openinline-java-fim-7b-6b2208a058650957d6c0ee15) collection. Follow the [oMLX](../providers/omlx.md#java-fim) or [llama.cpp](../providers/llama-cpp.md#java-fim) instructions, then [select the model for Java](../configuration/languages.md#use-a-java-model). The timings below apply to MLX on Apple silicon.

OpenInline [0.11.0](https://github.com/OpenInline/OpenInline/commit/7644123fe6d8d316a00c2440c6c2c662bc500650) · Java FIM v0.1.0 · oMLX 0.8.5 · M5 Ultra Mac Studio. [Method and results](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/release-0.11)

## How long can you wait?

We timed 512 real Java gaps per model. A match reproduces the original insertion exactly. The deadline column counts matches ready within 250 ms. A different solution can work just as well, so we also ran [executable tests](#does-the-code-work).

**Base** is Qwen2.5-Coder without tuning. **+ LoRA** loads the Java adapter on that base. **Fused** includes the tuning in the download. Q4 and Q8 mean 4-bit and 8-bit weights.

| Model | Matched / 512 | ≤250 ms | Parse errors | Median | P95 | Peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1.5B Base Q8 | 159 | 152 | 12 | 83.2 ms | 455.0 ms | 3.29 GB |
| 1.5B Q8 + LoRA | 172 | 172 | 3 | 80.5 ms | 154.1 ms | 3.30 GB |
| 1.5B Fused Q8 | 173 | 173 | 3 | 78.0 ms | 147.0 ms | 3.26 GB |
| 1.5B Base Q4 | 146 | 137 | 17 | 79.0 ms | 386.5 ms | 2.56 GB |
| 1.5B Q4 + LoRA | 156 | 156 | 5 | 74.7 ms | 155.0 ms | 2.60 GB |
| 1.5B Fused Q4 | 161 | 161 | 4 | 71.4 ms | 147.1 ms | 2.54 GB |
| 7B Base Q8 | 190 | 126 | 10 | 237.8 ms | 712.3 ms | 9.65 GB |
| 7B Q8 + LoRA | 216 | 144 | 6 | 233.9 ms | 435.8 ms | 9.70 GB |
| 7B Fused Q8 | 216 | 150 | 5 | 230.1 ms | 425.8 ms | 9.65 GB |
| 7B Base Q4 | 185 | 159 | 10 | 190.3 ms | 464.7 ms | 5.87 GB |
| 7B Q4 + LoRA | 199 | 171 | 4 | 187.4 ms | 312.1 ms | 5.98 GB |
| 7B Fused Q4 | 198 | 174 | 4 | 185.0 ms | 308.1 ms | 5.87 GB |

At 250 ms, fused 1.5B Q8 and 7B Q4 were one match apart. At 300 ms the difference grew to 18 in favor of 7B Q4. The 7B Q8 fine-tune matched 26 more edits than its base and introduced five fewer parse errors. We parsed the edited files without running them.

## Does the code work?

These 160 separate tasks accept different implementations. We compared each method with a reference on multiple inputs. The tests cover ten categories, including collections, dates and error handling. They favor short methods.

| Model | Reference | Other passing | Passed / 160 | ≤250 ms |
| --- | ---: | ---: | ---: | ---: |
| 1.5B Base Q8 | 100 | 30 | 130 | 130 |
| 1.5B Q8 + LoRA | 101 | 30 | 131 | 131 |
| 1.5B Fused Q8 | 100 | 31 | 131 | 131 |
| 1.5B Base Q4 | 78 | 39 | 117 | 117 |
| 1.5B Q4 + LoRA | 83 | 41 | 124 | 124 |
| 1.5B Fused Q4 | 82 | 39 | 121 | 121 |
| 7B Base Q8 | 111 | 33 | 144 | 142 |
| 7B Q8 + LoRA | 112 | 34 | 146 | 144 |
| 7B Fused Q8 | 113 | 33 | 146 | 144 |
| 7B Base Q4 | 114 | 32 | 146 | 146 |
| 7B Q4 + LoRA | 112 | 32 | 144 | 144 |
| 7B Fused Q4 | 113 | 34 | 147 | 147 |

The 7B fused models passed just one or two more tasks than their respective bases. The strongest evidence for Java tuning here is closer agreement with real edits and fewer long waits. The one-task difference between the two 7B builds is too small to recommend one for correctness alone.

## Method

We used the same 512 edits and 160 tasks as the earlier study, with the released extension’s completion code outside VS Code. We kept silent results in the denominator. A parse error means a visible edit broke a previously valid file. A test timeout counts as a miss. We reviewed generated variants before compiling the standalone methods for Java 17.

[Compare all deadlines and configurations](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/release-0.11) · [Switch languages in VS Code](index.md#switching-languages-in-vs-code)

<details markdown="1">
<summary>Earlier Java results and 1,873-gap replay</summary>

### Original edits in the development build

We ran the same 512 Java gaps once per configuration in the OpenInline 0.11.0 preview. A match reproduces the original insertion exactly. The deadline columns count only matches ready in time. A different implementation may also work, as the [executable tests](#executable-results-in-the-development-build) show.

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

### Executable results in the development build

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

</details>
